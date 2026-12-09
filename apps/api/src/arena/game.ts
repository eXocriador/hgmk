import {
  answerFromPublic,
  isCorrect,
  normalizeAnswer,
  publicQuestion,
  score,
  shuffledOrder,
  NAME_MAX,
  UNSCORED,
  type AnswerPayload,
  type GameMode,
  type HostState,
  type Phase,
  type PlayerState,
  type PublicQuestion,
  type Question,
  type RevealStats,
  type Scored,
  type Standing,
  type TeamStanding,
  type AvatarKey,
  type ColorKey,
} from '@hgmk/protocol';
import type { GameStore } from './store.js';
import { idsFor } from '../lib/item-ids.js';
import { arena as m } from '../i18n/uk.js';

export const INTRO_MS = 4000;
export const LOBBY_GRACE_MS = 20_000;

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
};

export interface Sink {
  host(gameId: string, state: HostState): void;
  player(gameId: string, key: string, state: PlayerState): void;
  closed(gameId: string, key: string | null, reason: string): void;
}

interface PlayerRec {
  key: string;
  dbId: string;
  playerId: string;
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
  team: string | null;
  points: number;
  correct: number;
  rank: number;
  prevRank: number;
  connected: number;
}

interface AnswerRec {
  payload: AnswerPayload;
  scored: Scored;
  elapsedMs: number;
}

export interface GameInit {
  id: string;
  pin: string;
  title: string;
  mode: GameMode;
  teams: string[];
  questions: Question[];
}

export interface Joiner {
  key: string;
  playerId: string;
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
  team: string | null;
}

export class GameError extends Error {}

export class Game {
  readonly id: string;
  readonly pin: string;
  readonly title: string;
  readonly mode: GameMode;
  readonly teams: string[];
  readonly questions: Question[];

  phase: Phase = 'lobby';
  index = -1;
  deadline: number | null = null;
  lastActivity: number;

  private players = new Map<string, PlayerRec>();
  private answers = new Map<string, AnswerRec>();
  private publicQuestions = new Map<number, PublicQuestion>();
  private answerStart = 0;
  private timer: unknown = null;
  private reveal: RevealStats | null = null;
  private hosts = 0;

  constructor(
    init: GameInit,
    private readonly store: GameStore,
    private readonly sink: Sink,
    private readonly clock: Clock = systemClock,
    private readonly onError: (error: unknown) => void = () => {},
  ) {
    this.id = init.id;
    this.pin = init.pin;
    this.title = init.title;
    this.mode = init.mode;
    this.teams = init.teams;
    this.questions = init.questions;
    this.lastActivity = clock.now();
  }

  get started(): boolean {
    return this.phase !== 'lobby';
  }

  get over(): boolean {
    return this.phase === 'finished';
  }

  get hostConnected(): boolean {
    return this.hosts > 0;
  }

  hasPlayer(key: string): boolean {
    return this.players.has(key);
  }

  playerName(key: string): string | null {
    return this.players.get(key)?.name ?? null;
  }

  hostAttached(): void {
    this.hosts += 1;
    this.touch();
    this.emitHost();
  }

  hostDetached(): void {
    this.hosts = Math.max(0, this.hosts - 1);
  }

  async join(j: Joiner): Promise<void> {
    if (this.over) throw new GameError(m.over);
    const existing = this.players.get(j.key);
    if (existing) {
      existing.connected += 1;
      this.touch();
      this.emitAll();
      return;
    }
    const name = this.uniqueName(j.name.trim().slice(0, NAME_MAX));
    if (!name) throw new GameError(m.nameRequired);
    let team: string | null = null;
    if (this.mode === 'teams') {
      if (!j.team || !this.teams.includes(j.team)) throw new GameError(m.pickTeam);
      team = j.team;
    }
    const dbId = await this.store.addPlayer(this.id, { playerId: j.playerId, name, color: j.color, avatar: j.avatar, team });
    // Re-check after await in case the same key joined from another tab.
    const raced = this.players.get(j.key);
    if (raced) {
      raced.connected += 1;
    } else {
      const rank = this.players.size + 1;
      this.players.set(j.key, { key: j.key, dbId, playerId: j.playerId, name, color: j.color, avatar: j.avatar, team, points: 0, correct: 0, rank, prevRank: rank, connected: 1 });
    }
    this.touch();
    this.emitAll();
  }

  /** Keep lobby seat for LOBBY_GRACE_MS on accidental disconnect so page reloads don't drop players. */
  playerDetached(key: string, explicit = false): void {
    const p = this.players.get(key);
    if (!p) return;
    p.connected = Math.max(0, p.connected - 1);
    if (!this.started && p.connected === 0) {
      if (explicit) this.players.delete(key);
      else
        this.clock.setTimeout(() => {
          const still = this.players.get(key);
          if (!this.started && still && still.connected === 0) {
            this.players.delete(key);
            this.emitAll();
          }
        }, LOBBY_GRACE_MS);
    }
    this.emitAll();
    this.maybeCloseEarly();
  }

  kick(key: string): void {
    if (!this.players.delete(key)) return;
    this.answers.delete(key);
    this.sink.closed(this.id, key, m.removed);
    this.recomputeRanks(false);
    this.emitAll();
  }

  next(): void {
    this.touch();
    switch (this.phase) {
      case 'lobby':
        if (this.questions.length === 0) throw new GameError(m.noQuestions);
        if (this.players.size === 0) throw new GameError(m.noPlayers);
        void this.store.markStarted(this.id).catch(this.onError);
        this.beginQuestion(0);
        return;
      case 'intro':
        this.openAnswers();
        return;
      case 'answering':
        this.closeAnswers();
        return;
      case 'reveal':
        if (this.index >= this.questions.length - 1) void this.finish('finished');
        else this.setPhase('leaderboard');
        return;
      case 'leaderboard':
        this.beginQuestion(this.index + 1);
        return;
      case 'finished':
        return;
    }
  }

  async answer(key: string, raw: unknown): Promise<void> {
    if (this.phase !== 'answering') throw new GameError(m.timeUp);
    const p = this.players.get(key);
    if (!p) throw new GameError(m.notInThisGame);
    if (this.answers.has(key)) throw new GameError(m.answered);
    const q = this.questions[this.index]!;
    const payload = normalizeAnswer(q, answerFromPublic(q, raw, this.itemIds(this.index)));
    if (!payload) throw new GameError(m.unrecognized);
    const elapsedMs = Math.max(0, this.clock.now() - this.answerStart);
    const scored = score(q, payload, elapsedMs);
    this.answers.set(key, { payload, scored, elapsedMs });
    const index = this.index;
    void this.store
      .saveAnswer(this.id, p.dbId, index, payload, scored, elapsedMs)
      .catch(this.onError);
    this.emitAll();
    const waiting = [...this.players.values()].some((x) => x.connected > 0 && !this.answers.has(x.key));
    if (!waiting) this.closeAnswers();
  }

  async end(): Promise<void> {
    this.clearTimer();
    if (this.over) return;
    if (!this.started) {
      this.phase = 'finished';
      await this.store.finish(this.id, 'aborted', []).catch(this.onError);
      this.sink.closed(this.id, null, m.closed);
      return;
    }
    if (this.phase === 'answering') this.closeAnswers();
    await this.finish('finished');
  }

  async abort(): Promise<void> {
    this.clearTimer();
    if (this.over) return;
    this.phase = 'finished';
    this.recomputeRanks(false);
    await this.store.finish(this.id, 'aborted', this.finalStandings()).catch(this.onError);
  }

  private beginQuestion(i: number): void {
    this.index = i;
    this.answers.clear();
    this.reveal = null;
    this.setPhase('intro', INTRO_MS, () => this.openAnswers());
  }

  private openAnswers(): void {
    const q = this.questions[this.index]!;
    this.answerStart = this.clock.now();
    this.setPhase('answering', q.time * 1000, () => this.closeAnswers());
  }

  private closeAnswers(): void {
    if (this.phase !== 'answering') return;
    const q = this.questions[this.index]!;
    for (const [key, a] of this.answers) {
      const p = this.players.get(key);
      if (!p) continue;
      p.points += a.scored.points;
      if (!UNSCORED.has(q.type) && isCorrect(a.scored.accuracy)) p.correct += 1;
    }
    this.recomputeRanks(true);
    this.reveal = revealStats(q, [...this.answers.values()]);
    void this.store.saveReveal(this.id, this.index, this.reveal).catch(this.onError);
    this.setPhase('reveal');
  }

  private async finish(status: 'finished' | 'aborted'): Promise<void> {
    this.clearTimer();
    this.phase = 'finished';
    this.deadline = null;
    this.recomputeRanks(false);
    this.emitAll();
    await this.store.finish(this.id, status, this.finalStandings()).catch(this.onError);
  }

  private setPhase(phase: Phase, ms?: number, after?: () => void): void {
    this.clearTimer();
    this.phase = phase;
    this.deadline = ms === undefined ? null : this.clock.now() + ms;
    if (ms !== undefined && after) this.timer = this.clock.setTimeout(after, ms);
    this.emitAll();
  }

  private clearTimer(): void {
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
  }

  private maybeCloseEarly(): void {
    if (this.phase !== 'answering' || this.answers.size === 0) return;
    const waiting = [...this.players.values()].some((x) => x.connected > 0 && !this.answers.has(x.key));
    if (!waiting) this.closeAnswers();
  }

  private recomputeRanks(shift: boolean): void {
    const sorted = this.sortedPlayers();
    sorted.forEach((p, i) => {
      if (shift) p.prevRank = p.rank;
      p.rank = i + 1;
    });
  }

  private sortedPlayers(): PlayerRec[] {
    return [...this.players.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'uk'));
  }

  private finalStandings() {
    return this.sortedPlayers().map((p) => ({ playerId: p.dbId, points: p.points, rank: p.rank }));
  }

  standings(): Standing[] {
    return this.sortedPlayers().map((p) => ({
      key: p.key,
      name: p.name,
      team: p.team,
      points: p.points,
      delta: p.prevRank - p.rank,
      connected: p.connected > 0,
      color: p.color,
      avatar: p.avatar,
    }));
  }

  teamStandings(): TeamStanding[] {
    if (this.mode !== 'teams') return [];
    return this.teams
      .map((team) => {
        const members = [...this.players.values()].filter((p) => p.team === team);
        const total = members.reduce((s, p) => s + p.points, 0);
        return { team, members: members.length, points: members.length ? Math.round(total / members.length) : 0 };
      })
      .filter((t) => t.members > 0)
      .sort((a, b) => b.points - a.points);
  }

  private currentPublic(): PublicQuestion | null {
    if (this.index < 0 || this.phase === 'lobby' || this.phase === 'finished') return null;
    let pq = this.publicQuestions.get(this.index);
    if (!pq) {
      pq = publicQuestion(this.questions[this.index]!, (n) => shuffledOrder(n), this.itemIds(this.index));
      this.publicQuestions.set(this.index, pq);
    }
    // Hide answer options during the intro phase.
    if (this.phase === 'intro') return { type: 'wordcloud', text: pq.text, image: pq.image, time: pq.time };
    return pq;
  }

  /** Public ids of question `index`'s ordering items: secret to the game, so an id never tells an item's place. */
  private itemIds(index: number) {
    return idsFor(`game:${this.id}:${index}`);
  }

  hostState(): HostState {
    const showReveal = this.phase === 'reveal' && this.reveal;
    return {
      serverNow: this.clock.now(),
      gameId: this.id,
      pin: this.pin,
      title: this.title,
      mode: this.mode,
      teams: this.teams,
      phase: this.phase,
      index: this.index,
      total: this.questions.length,
      question: this.currentPublic(),
      deadline: this.deadline,
      answered: this.answers.size,
      players: this.standings(),
      teamStandings: this.teamStandings(),
      reveal: showReveal ? { question: this.questions[this.index]!, stats: this.reveal! } : null,
    };
  }

  playerState(key: string): PlayerState | null {
    const p = this.players.get(key);
    if (!p) return null;
    const a = this.answers.get(key);
    const inReveal = this.phase === 'reveal';
    return {
      serverNow: this.clock.now(),
      gameId: this.id,
      title: this.title,
      mode: this.mode,
      teams: this.teams,
      phase: this.phase,
      index: this.index,
      total: this.questions.length,
      question: this.currentPublic(),
      deadline: this.deadline,
      me: { name: p.name, color: p.color, avatar: p.avatar, team: p.team, points: p.points, rank: p.rank, total: this.players.size, correct: p.correct, scored: this.questions.filter((x) => !UNSCORED.has(x.type)).length },
      answered: Boolean(a),
      result: inReveal
        ? a
          ? { accuracy: a.scored.accuracy, points: a.scored.points, correct: isCorrect(a.scored.accuracy) }
          : { accuracy: 0, points: 0, correct: false }
        : null,
      reveal: inReveal ? { question: this.questions[this.index]! } : null,
      podium: this.phase === 'finished' ? this.standings().slice(0, 3) : null,
      teamStandings: this.phase === 'finished' || this.phase === 'leaderboard' ? this.teamStandings() : [],
    };
  }

  private emitHost(): void {
    this.sink.host(this.id, this.hostState());
  }

  emitAll(): void {
    this.emitHost();
    for (const key of this.players.keys()) {
      const s = this.playerState(key);
      if (s) this.sink.player(this.id, key, s);
    }
  }

  private touch(): void {
    this.lastActivity = this.clock.now();
  }

  private uniqueName(name: string): string {
    if (!name) return '';
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, NAME_MAX - 3)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }
}

export function revealStats(q: Question, answers: { payload: AnswerPayload; scored: Scored }[]): RevealStats {
  switch (q.type) {
    case 'single':
    case 'multi':
    case 'poll': {
      const counts = q.options.map(() => 0);
      for (const a of answers) if ('choice' in a.payload) for (const c of a.payload.choice) counts[c] = (counts[c] ?? 0) + 1;
      if (q.type === 'poll') return { kind: 'poll', counts };
      return { kind: 'choice', counts, correct: q.type === 'single' ? [q.correct] : q.correct };
    }
    case 'number':
      return {
        kind: 'number',
        values: answers.flatMap((a) => ('value' in a.payload ? [a.payload.value] : [])),
        correct: q.correct,
        unit: q.unit ?? null,
      };
    case 'map':
      return {
        kind: 'map',
        points: answers.flatMap((a) => ('point' in a.payload ? [a.payload.point] : [])),
        correct: q.correct,
        radiusKm: q.radiusKm,
      };
    case 'order': {
      const accs = answers.map((a) => a.scored.accuracy ?? 0);
      return {
        kind: 'order',
        correct: q.items,
        averageAccuracy: accs.length ? accs.reduce((s, x) => s + x, 0) / accs.length : 0,
      };
    }
    case 'wordcloud': {
      const counts = new Map<string, { text: string; count: number }>();
      for (const a of answers) {
        if (!('text' in a.payload)) continue;
        const k = a.payload.text.toLowerCase();
        const cur = counts.get(k);
        if (cur) cur.count += 1;
        else counts.set(k, { text: a.payload.text, count: 1 });
      }
      return { kind: 'words', words: [...counts.values()].sort((x, y) => y.count - x.count).slice(0, 60) };
    }
  }
}
