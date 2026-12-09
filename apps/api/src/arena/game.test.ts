import { describe, expect, it } from 'vitest';
import { accuracy, orderAccuracy, score, speedFactor, type HostState, type PlayerState, type Question } from '@hgmk/protocol';
import { Game, INTRO_MS, LOBBY_GRACE_MS, type Clock, type Sink } from './game.js';
import type { GameStore } from './store.js';
import { arena as m } from '../i18n/uk.js';

function fakeClock() {
  let now = 1_000_000;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock = {
    now: () => now,
    setTimeout: (fn, ms) => {
      seq += 1;
      timers.set(seq, { at: now + ms, fn });
      return seq;
    },
    clearTimeout: (h) => void timers.delete(h as number),
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at <= now && timers.has(id)) {
        timers.delete(id);
        t.fn();
      }
    }
  };
  return { clock, advance };
}

function memoryStore() {
  const calls: string[] = [];
  const answers: { playerId: string; index: number; points: number }[] = [];
  let finished: { status: string; standings: { playerId: string; points: number; rank: number }[] } | null = null;
  let n = 0;
  const store: GameStore = {
    createGame: async () => void calls.push('create'),
    addPlayer: async () => `p${++n}`,
    saveAnswer: async (_g, playerId, index, _a, scored) => void answers.push({ playerId, index, points: scored.points }),
    saveReveal: async () => void calls.push('reveal'),
    markStarted: async () => void calls.push('started'),
    finish: async (_g, status, standings) => {
      finished = { status, standings };
    },
  };
  return { store, calls, answers, finished: () => finished };
}

function recorder() {
  let host: HostState | null = null;
  const players = new Map<string, PlayerState>();
  const closed: string[] = [];
  const sink: Sink = {
    host: (_g, s) => (host = s),
    player: (_g, key, s) => void players.set(key, s),
    closed: (_g, key, reason) => void closed.push(`${key ?? '*'}:${reason}`),
  };
  return { sink, host: () => host!, player: (k: string) => players.get(k)!, closed };
}

const single: Question = { type: 'single', text: 'How many?', time: 10, speed: true, options: ['1', '2', '3'], correct: 1 };
const number: Question = { type: 'number', text: 'Rainfall, mm', time: 20, speed: false, correct: 40, tolerance: 5, range: 25, unit: 'mm' };
const order: Question = { type: 'order', text: 'Beaufort', time: 20, speed: false, items: ['calm', 'breeze', 'gale', 'hurricane'] };
const words: Question = { type: 'wordcloud', text: 'One word about water', time: 20, speed: false };

function setup(questions: Question[], mode: 'solo' | 'teams' = 'solo', teams: string[] = []) {
  const { clock, advance } = fakeClock();
  const mem = memoryStore();
  const rec = recorder();
  const game = new Game({ id: 'g1', pin: '123456', title: 'Eco', mode, teams, questions }, mem.store, rec.sink, clock);
  return { game, advance, mem, rec };
}

describe('scoring', () => {
  it('single: right or wrong', () => {
    expect(accuracy(single, { choice: [1] })).toBe(1);
    expect(accuracy(single, { choice: [0] })).toBe(0);
  });

  it('multi: hits minus misses over solutions (Razzia BALANCED)', () => {
    const q: Question = { type: 'multi', text: 'x', time: 10, speed: false, options: ['a', 'b', 'c', 'd'], correct: [0, 2] };
    expect(accuracy(q, { choice: [0, 2] })).toBe(1);
    expect(accuracy(q, { choice: [0] })).toBe(0.5);
    expect(accuracy(q, { choice: [0, 1] })).toBe(0);
    expect(accuracy(q, { choice: [0, 1, 2, 3] })).toBe(0);
  });

  it('number: full within tolerance, linear to zero at range', () => {
    expect(accuracy(number, { value: 44 })).toBe(1);
    expect(accuracy(number, { value: 55 })).toBeCloseTo(0.5);
    expect(accuracy(number, { value: 70 })).toBe(0);
  });

  it('map: by great-circle distance', () => {
    const q: Question = {
      type: 'map', text: 'Kinburn Spit', time: 30, speed: false,
      correct: { lat: 46.55, lng: 31.6 }, radiusKm: 5, maxKm: 105, view: { center: { lat: 46.6, lng: 32.6 }, zoom: 8 },
    };
    expect(accuracy(q, { point: { lat: 46.56, lng: 31.61 } })).toBe(1);
    const mid = accuracy(q, { point: { lat: 46.55, lng: 32.32 } })!;
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
  });

  it('order: share of correctly ordered pairs', () => {
    expect(orderAccuracy([0, 1, 2, 3])).toBe(1);
    expect(orderAccuracy([3, 2, 1, 0])).toBe(0);
    expect(orderAccuracy([1, 0, 2, 3])).toBeCloseTo(5 / 6);
  });

  it('speed halves the points at the last moment, only when enabled', () => {
    expect(speedFactor(0, 10)).toBe(1);
    expect(speedFactor(10_000, 10)).toBe(0.5);
    expect(score(single, { choice: [1] }, 5000).points).toBe(750);
    expect(score(number, { value: 40 }, 19_000).points).toBe(1000);
  });

  it('poll and wordcloud carry no points', () => {
    expect(score(words, { text: 'life' }, 0)).toEqual({ accuracy: null, points: 0 });
  });
});

describe('game flow', () => {
  it('lobby → intro → answering → reveal → leaderboard → … → finished', async () => {
    const { game, advance, mem, rec } = setup([single, number]);
    await game.join({ key: 'u:a', playerId: 'a', color: 'sky', avatar: 'fox', name: 'Anya', team: null });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'Bohdan', team: null });
    expect(rec.host().players.map((p) => p.name).sort()).toEqual(['Anya', 'Bohdan']);

    game.next();
    expect(game.phase).toBe('intro');
    expect(rec.player('u:a').question).toMatchObject({ text: 'How many?' });
    expect(rec.player('u:a').question).not.toHaveProperty('options');

    advance(INTRO_MS);
    expect(game.phase).toBe('answering');
    expect(rec.player('u:a').question).toHaveProperty('options');

    advance(2000);
    await game.answer('u:a', { choice: [1] });
    await game.answer('g:b', { choice: [0] });
    expect(game.phase).toBe('reveal');
    expect(rec.player('u:a').result).toMatchObject({ correct: true, points: 900 });
    expect(rec.player('g:b').result).toMatchObject({ correct: false, points: 0 });
    expect(rec.host().reveal?.stats).toEqual({ kind: 'choice', counts: [1, 1, 0], correct: [1] });

    game.next();
    expect(game.phase).toBe('leaderboard');
    game.next();
    advance(INTRO_MS);
    advance(20_000);
    expect(game.phase).toBe('reveal');
    expect(rec.player('g:b').result).toMatchObject({ points: 0 });

    game.next();
    expect(game.phase).toBe('finished');
    await Promise.resolve();
    expect(mem.finished()).toMatchObject({ status: 'finished', standings: [{ playerId: 'p1', points: 900, rank: 1 }, { rank: 2 }] });
    expect(rec.player('g:b').podium?.[0]?.name).toBe('Anya');
    expect(mem.answers).toHaveLength(2);
  });

  it('refuses a second answer and an answer outside the window', async () => {
    const { game, advance } = setup([single]);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: null });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'B', team: null });
    await expect(game.answer('g:a', { choice: [1] })).rejects.toThrow(m.timeUp);
    game.next();
    advance(INTRO_MS);
    await game.answer('g:a', { choice: [1] });
    await expect(game.answer('g:a', { choice: [0] })).rejects.toThrow(m.answered);
    await expect(game.answer('g:b', { choice: [9] })).rejects.toThrow(m.unrecognized);
  });

  it('a disconnected player does not hold the question open', async () => {
    const { game, advance } = setup([single]);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: null });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'B', team: null });
    game.next();
    advance(INTRO_MS);
    await game.answer('g:a', { choice: [1] });
    expect(game.phase).toBe('answering');
    game.playerDetached('g:b');
    expect(game.phase).toBe('reveal');
  });

  it('rejoin by the same key keeps points and name', async () => {
    const { game, advance, rec } = setup([single, number]);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: null });
    game.next();
    advance(INTRO_MS);
    await game.answer('g:a', { choice: [1] });
    game.playerDetached('g:a');
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'another name', team: null });
    expect(rec.player('g:a').me).toMatchObject({ name: 'A', points: 1000 });
  });

  it('lobby: a dropped connection keeps the seat for a grace period, an explicit exit does not', async () => {
    const { game, advance, rec } = setup([single]);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: null });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'B', team: null });
    game.playerDetached('g:a');
    expect(game.hasPlayer('g:a')).toBe(true);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: null });
    advance(LOBBY_GRACE_MS);
    expect(game.hasPlayer('g:a')).toBe(true);
    game.playerDetached('g:a');
    advance(LOBBY_GRACE_MS);
    expect(game.hasPlayer('g:a')).toBe(false);
    game.playerDetached('g:b', true);
    expect(game.hasPlayer('g:b')).toBe(false);
    expect(rec.host().players).toEqual([]);
  });

  it('duplicate names get a suffix', async () => {
    const { game, rec } = setup([single]);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'Olya', team: null });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'olya', team: null });
    expect(rec.player('g:b').me.name).toBe('olya 2');
  });

  it('teams: a team is required and scored as the average per member', async () => {
    const { game, advance, rec } = setup([single], 'teams', ['EC-21', 'HZ-31']);
    await expect(game.join({ key: 'g:x', playerId: 'x', color: 'sky', avatar: 'fox', name: 'X', team: null })).rejects.toThrow(m.pickTeam);
    await game.join({ key: 'g:a', playerId: 'x', color: 'sky', avatar: 'fox', name: 'A', team: 'EC-21' });
    await game.join({ key: 'g:b', playerId: 'x', color: 'sky', avatar: 'fox', name: 'B', team: 'EC-21' });
    await game.join({ key: 'g:c', playerId: 'x', color: 'sky', avatar: 'fox', name: 'C', team: 'HZ-31' });
    game.next();
    advance(INTRO_MS);
    await game.answer('g:a', { choice: [1] });
    await game.answer('g:b', { choice: [0] });
    await game.answer('g:c', { choice: [1] });
    game.next();
    expect(rec.host().teamStandings).toEqual([
      { team: 'HZ-31', points: 1000, members: 1 },
      { team: 'EC-21', points: 500, members: 2 },
    ]);
  });

  it('order questions are shuffled for players, and an item id is read through the game\'s secret ids', async () => {
    const { game, advance, rec } = setup([order]);
    for (const k of ['a', 'b']) await game.join({ key: `g:${k}`, playerId: k, color: 'sky', avatar: 'fox', name: k, team: null });
    game.next();
    advance(INTRO_MS);
    const q = rec.player('g:a').question;
    if (q?.type !== 'order' || order.type !== 'order') throw new Error('not an order question');
    expect(q.items.map((i) => i.text)).not.toEqual(order.items);
    expect(q.items.map((i) => i.id).sort()).toEqual([0, 1, 2, 3]);
    const idOf = new Map(q.items.map((i) => [i.text, i.id]));
    const placeOf = new Map(q.items.map((i) => [i.id, order.items.indexOf(i.text)]));
    // The right order named by public ids scores full points.
    await game.answer('g:a', { order: order.items.map((t) => idOf.get(t)) });
    // Ids sorted as numbers are not the right order: they score what the places they name are worth.
    const sorted = [...placeOf.keys()].sort((x, y) => x - y);
    await game.answer('g:b', { order: sorted });
    advance(order.time * 1000);
    expect(rec.player('g:a').result).toMatchObject({ correct: true, points: 1000 });
    expect(rec.player('g:b').result?.accuracy).toBeCloseTo(orderAccuracy(sorted.map((id) => placeOf.get(id)!)));
  });

  it('an order item\'s public id is not its place', async () => {
    // Each game draws its own secret ids; across 20 games, ids equal to places everywhere is a 24^-20 chance.
    let leaks = 0;
    for (let g = 0; g < 20; g++) {
      const { clock, advance } = fakeClock();
      const rec = recorder();
      const game = new Game({ id: `g${g}`, pin: '123456', title: 'Eco', mode: 'solo', teams: [], questions: [order] }, memoryStore().store, rec.sink, clock);
      await game.join({ key: 'g:a', playerId: 'a', color: 'sky', avatar: 'fox', name: 'a', team: null });
      game.next();
      advance(INTRO_MS);
      const q = rec.player('g:a').question;
      if (q?.type !== 'order' || order.type !== 'order') throw new Error('not an order question');
      if (q.items.every((i) => order.items.indexOf(i.text) === i.id)) leaks++;
    }
    expect(leaks).toBeLessThan(20);
  });

  it('wordcloud groups words case-insensitively', async () => {
    const { game, advance, rec } = setup([words]);
    for (const k of ['a', 'b', 'c']) await game.join({ key: `g:${k}`, playerId: 'x', color: 'sky', avatar: 'fox', name: k, team: null });
    game.next();
    advance(INTRO_MS);
    await game.answer('g:a', { text: 'Life' });
    await game.answer('g:b', { text: 'life ' });
    await game.answer('g:c', { text: 'Dnipro' });
    expect(rec.host().reveal?.stats).toEqual({ kind: 'words', words: [{ text: 'Life', count: 2 }, { text: 'Dnipro', count: 1 }] });
  });

  it('cannot start without players; ending an unstarted game aborts it', async () => {
    const { game, mem, rec } = setup([single]);
    expect(() => game.next()).toThrow(m.noPlayers);
    await game.end();
    expect(mem.finished()?.status).toBe('aborted');
    expect(rec.closed).toEqual([`*:${m.closed}`]);
  });
});
