import type { AvatarKey, ColorKey } from './identity.js';
import type { AnswerPayload, LatLng, PublicQuestion, Question } from './questions.js';

/**
 * Live game protocol (socket.io, namespace `/arena`).
 * A full state SNAPSHOT after every change instead of Razzia's event stream:
 * reconnect just resends it; cheap for a hundred players. Time is an absolute
 * `deadline` (epoch ms) plus `serverNow` so the client can correct its clock.
 */

export type Phase = 'lobby' | 'intro' | 'answering' | 'reveal' | 'leaderboard' | 'finished';

export type GameMode = 'solo' | 'teams';

export interface Standing {
  key: string;
  name: string;
  team: string | null;
  points: number;
  /** Places gained since the last question (for animation). */
  delta: number;
  connected: boolean;
  color: ColorKey;
  avatar: AvatarKey;
}

export interface TeamStanding {
  team: string;
  /** Per-member average: teams of different size compare fairly. */
  points: number;
  members: number;
}

export type RevealStats =
  | { kind: 'choice'; counts: number[]; correct: number[] }
  | { kind: 'number'; values: number[]; correct: number; unit: string | null }
  | { kind: 'map'; points: LatLng[]; correct: LatLng; radiusKm: number }
  | { kind: 'order'; correct: string[]; averageAccuracy: number }
  | { kind: 'poll'; counts: number[] }
  | { kind: 'words'; words: { text: string; count: number }[] };

export interface HostState {
  serverNow: number;
  gameId: string;
  pin: string;
  title: string;
  mode: GameMode;
  teams: string[];
  phase: Phase;
  index: number;
  total: number;
  question: PublicQuestion | null;
  deadline: number | null;
  answered: number;
  players: Standing[];
  teamStandings: TeamStanding[];
  reveal: { question: Question; stats: RevealStats } | null;
}

export interface PlayerResult {
  accuracy: number | null;
  points: number;
  correct: boolean;
}

export interface PlayerState {
  serverNow: number;
  gameId: string;
  title: string;
  mode: GameMode;
  teams: string[];
  phase: Phase;
  index: number;
  total: number;
  question: PublicQuestion | null;
  deadline: number | null;
  me: { name: string; color: ColorKey; avatar: AvatarKey; team: string | null; points: number; rank: number; total: number; correct: number; scored: number };
  answered: boolean;
  result: PlayerResult | null;
  reveal: { question: Question } | null;
  podium: Standing[] | null;
  teamStandings: TeamStanding[];
}

/** Name and avatar come from the player's profile, not the client. */
export interface JoinRequest {
  pin: string;
  team?: string | null;
}

/** Client -> server; replies via the `ack` callback. */
export interface ClientEvents {
  'host:create': (req: { quizId: string; mode: GameMode; teams: string[] }, ack: (r: Ack<{ gameId: string }>) => void) => void;
  'host:attach': (req: { gameId: string }, ack: (r: Ack<null>) => void) => void;
  'host:start': () => void;
  'host:next': () => void;
  'host:skip': () => void;
  'host:kick': (key: string) => void;
  'host:end': () => void;
  'player:check': (pin: string, ack: (r: Ack<{ title: string; mode: GameMode; teams: string[]; you: string | null }>) => void) => void;
  'player:join': (req: JoinRequest, ack: (r: Ack<null>) => void) => void;
  'player:answer': (answer: AnswerPayload, ack: (r: Ack<null>) => void) => void;
  'player:leave': () => void;
}

export interface ServerEvents {
  'host:state': (s: HostState) => void;
  'player:state': (s: PlayerState) => void;
  /** Game closed or player kicked; client returns to the join screen. */
  'game:closed': (reason: string) => void;
  'host:error': (message: string) => void;
}

export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export const PIN_LENGTH = 6;
export const NAME_MAX = 24;
export const ARENA_NAMESPACE = '/arena';
