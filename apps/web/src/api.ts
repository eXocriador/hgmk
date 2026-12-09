import { PLAYER_HEADER, type AvatarKey, type ColorKey, type PublicQuestion, type Question, type QuizTheme, type RevealStats } from '@hgmk/protocol';
import { playerToken } from './lib/player';
import { common } from './i18n/uk';

/**
 * API client. The server knows a player by profile key (`x-hgmk-player`
 * header), the admin by the sign-in cookie (`lib/auth.ts`, `/api/account`).
 * Our routes reject with `{detail: {code, message}}`; `message` is Ukrainian
 * and shown as is.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    const token = playerToken();
    const headers = new Headers(init.headers);
    if (token) headers.set(PLAYER_HEADER, token);
    response = await fetch(url, { credentials: 'same-origin', ...init, headers });
  } catch {
    throw new ApiError(0, 'network', common.network);
  }
  const text = await response.text();
  if (!response.ok) {
    let code = 'http-error';
    let message: string = common.serverError;
    try {
      const body = JSON.parse(text) as { detail?: { code?: string; message?: string } };
      code = body.detail?.code ?? code;
      message = body.detail?.message ?? message;
    } catch {
      /* body is not JSON */
    }
    throw new ApiError(response.status, code, message);
  }
  return (text === '' ? null : JSON.parse(text)) as T;
}

const json = (body: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const get = <T>(url: string) => request<T>(url);
export const post = <T>(url: string, body: unknown) => request<T>(url, json(body));
export const put = <T>(url: string, body: unknown) => request<T>(url, json(body, 'PUT'));
export const del = <T>(url: string) => request<T>(url, { method: 'DELETE' });

export async function upload(file: File, kind: 'image' | 'file'): Promise<{ id: string; url: string; name: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  return request(`/api/admin/files${kind === 'image' ? '?kind=image' : ''}`, { method: 'POST', body: form });
}


export interface Player {
  id: string;
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
}

/** Whose face to show next to the name in tables. */
export interface Face {
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
}

export interface Me {
  player: Player | null;
  admin: boolean;
  /** Sections with content; empty ones are not in the menu. */
  sections: { news: boolean; events: boolean; info: boolean; materials: boolean; practice: boolean; games: boolean; play: boolean; past: boolean; valentines: boolean };
  /** PINs of open lobbies. */
  live: string[];
}

export interface Stats {
  games: number;
  points: number;
  wins: number;
  best: number | null;
  forecasts: number;
  practice: number;
}

export interface Weather {
  at: string;
  temp: number;
  code: number;
  wind: number;
}

export interface Post {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published_at: string;
  updated_at?: string;
}

export interface EventItem {
  id: string;
  title: string;
  description?: string;
  place: string | null;
  starts_at: string;
  ends_at: string | null;
  organizer?: string | null;
  /** The Arena quiz held at this event: its results are at `/arena/events/:quiz_id`. */
  quiz_id?: string | null;
  /** How precise the date is: hours, a whole day, a deadline or a whole month. */
  dates?: 'time' | 'day' | 'deadline' | 'month';
}

export interface Lobby {
  pin: string;
  title: string;
  players: number;
}

export interface Home {
  lobbies: Lobby[];
  playEvent: { title: string; theme: QuizTheme | null; questions: number } | null;
  weather: Weather | null;
  yesterday: { day: string; t_max: number; t_min: number; precip_mm: number; wind_max: number } | null;
  posts: Post[];
  events: EventItem[];
  recent: EventItem[];
  lastGame: { id: string; title: string; finished_at: string; winner: string | null; players: number } | null;
  league: { target: string; done: boolean };
  top: (Face & { points: number; me: boolean })[];
  practice: { id: string; title: string; topic: string | null; theme: QuizTheme | null; questions: number }[];
  me: { games: number; points: number; rank: number | null } | null;
  totals: { players: number; since: string | null; runs: number; answers: number };
  past: (PastEventSummary & { finished: number; answers: number; top: (Face & { points: number })[] })[];
  /** Last seven observed days in the league city, oldest first. */
  week: { day: string; t_max: number; t_min: number; precip_mm: number }[];
  /** Only while the valentine box is open. */
  valentines: { closesAt: string; count: number } | null;
}

/** A held event: a solo quiz with rows in `play_runs`. */
export interface PastEventSummary {
  id: string;
  title: string;
  description: string;
  theme: QuizTheme | null;
  held_at: string;
  participants: number;
}

export interface PastEvent extends PastEventSummary {
  questions: number;
  scored: number;
  finished: number;
  answers: number;
}

export interface PastEventResult {
  event: PastEvent;
  people: { name: string; color: string; avatar: string; points: number; correct: number; current: number; finished: boolean; place: number; me: boolean }[];
}

export interface QuizSummary {
  id: string;
  title: string;
  topic: string | null;
  published: boolean;
  practice: boolean;
  updated_at: string;
  count: number;
  games: number;
  play_runs: number;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  topic: string | null;
  questions: Question[];
  published: boolean;
  practice: boolean;
  theme: QuizTheme | null;
}

export interface GameSummary {
  id: string;
  title: string;
  mode: 'solo' | 'teams';
  finished_at: string;
  questions: number;
  players: number;
  winner: string | null;
}

export interface GameDetail {
  game: {
    id: string;
    title: string;
    mode: 'solo' | 'teams';
    teams: string[];
    questions: Question[];
    reveals: (RevealStats | null)[];
    finished_at: string;
    practiceQuizId: string | null;
  };
  players: (Face & { team: string | null; points: number; rank: number | null; mine: boolean })[];
  myAnswers: { q_index: number; answer: unknown; accuracy: number | null; points: number }[];
}

export interface Rating {
  since: string;
  people: (Face & { points: number; games: number; me: boolean })[];
}

export interface PracticeItem {
  id: string;
  title: string;
  description: string;
  topic: string | null;
  theme: QuizTheme | null;
  questions: number;
  best: number | null;
  runs: number;
}

export interface PracticeQuiz {
  quiz: { id: string; title: string; description: string; topic: string | null; theme: QuizTheme | null };
  questions: PublicQuestion[];
}

export interface PageSummary {
  slug: string;
  title: string;
  sort: number;
}

export interface Page extends PageSummary {
  body: string;
  updated_at: string;
}

export interface Material {
  id: string;
  specialty: string;
  course: number;
  subject: string;
  title: string;
  description: string;
  url: string | null;
  file_id: string | null;
  file_name: string | null;
  file_size: number | null;
  created_at: string;
}

export interface DayPoints {
  tMax: number;
  tMin: number;
  rain: number;
  wind: number;
  total: number;
}

export interface League {
  target: string;
  forecast: { t_max: number; t_min: number; rain: boolean; wind_max: number } | null;
  history: {
    day: string;
    forecast: { t_max: number; t_min: number; rain: boolean; wind_max: number };
    observed: { t_max: number; t_min: number; precip_mm: number; wind_max: number } | null;
    points: DayPoints | null;
  }[];
  table: (Face & { points: number; days: number; me: boolean })[];
  lastDay: {
    day: string;
    observation: { t_max: number; t_min: number; precip_mm: number; wind_max: number };
    best: (Face & { points: number })[];
  } | null;
}

export type MediaKind = 'image' | 'video' | 'audio';
export type ValentineStatus = 'pending' | 'approved' | 'hidden';

export interface ValentineBox {
  opensAt: string | null;
  closesAt: string | null;
  open: boolean;
}

export interface MyValentine {
  id: string;
  to: string | null;
  body: string;
  anonymous: boolean;
  media: { kind: MediaKind; size: number } | null;
  link: string | null;
  status: ValentineStatus;
  createdAt: string;
}

export interface AdminValentine extends Omit<MyValentine, 'media'> {
  author: Face;
  media: { kind: MediaKind; size: number; url: string } | null;
}

/** Projector item: `from` is null for an anonymous valentine. */
export interface ShownValentine {
  id: string;
  to: string | null;
  body: string;
  from: Face | null;
  media: { kind: MediaKind; size: number; url: string } | null;
  link: string | null;
}
