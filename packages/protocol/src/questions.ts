/**
 * Arena question: one model for editor, game engine, archive and solo mode.
 * Beyond Kahoot's "pick an option": number estimate, map pin, ordering, and two
 * types with no right answer (poll, word cloud). The type decides the answer
 * shape (`AnswerPayload`) and the 0..1 accuracy that scores it (`scoring.ts`).
 */

import { questionProblems as problems, questionTypeLabels } from './i18n/uk.js';

export const QUESTION_TYPES = ['single', 'multi', 'number', 'map', 'order', 'poll', 'wordcloud'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = questionTypeLabels;

/** Types with no right answer: they give no points. */
export const UNSCORED: ReadonlySet<QuestionType> = new Set(['poll', 'wordcloud']);

export interface LatLng {
  lat: number;
  lng: number;
}

interface Base {
  text: string;
  /** Path `/api/media/…` or a full URL. */
  image?: string | null;
  /** Seconds. */
  time: number;
  /** Off by default for number and map questions. */
  speed: boolean;
  /** Shown after answering in the archive and solo mode. */
  explanation?: string | null;
}

export interface SingleQuestion extends Base {
  type: 'single';
  options: string[];
  correct: number;
}

export interface MultiQuestion extends Base {
  type: 'multi';
  options: string[];
  correct: number[];
}

export interface NumberQuestion extends Base {
  type: 'number';
  correct: number;
  /** Error that still gives full points. */
  tolerance: number;
  /** Error at which points reach zero; linear in between. */
  range: number;
  unit?: string | null;
}

export interface MapQuestion extends Base {
  type: 'map';
  correct: LatLng;
  /** Full points within this many km. */
  radiusKm: number;
  /** Zero points from this many km. */
  maxKm: number;
  /** Initial map view for the player. */
  view: { center: LatLng; zoom: number };
}

export interface OrderQuestion extends Base {
  type: 'order';
  /** In the CORRECT order; players see them shuffled. */
  items: string[];
}

export interface PollQuestion extends Base {
  type: 'poll';
  options: string[];
}

export interface WordcloudQuestion extends Base {
  type: 'wordcloud';
}

export type Question =
  | SingleQuestion
  | MultiQuestion
  | NumberQuestion
  | MapQuestion
  | OrderQuestion
  | PollQuestion
  | WordcloudQuestion;

/**
 * What the player sees BEFORE the reveal: no `correct`/`explanation`, ordering items shuffled. An item's `id` is
 * opaque: the server maps it to the item's place (`publicQuestion`'s `ids`), so the id never tells the answer.
 */
export type PublicQuestion =
  | { type: 'single' | 'multi' | 'poll'; text: string; image: string | null; time: number; options: string[] }
  | { type: 'number'; text: string; image: string | null; time: number; unit: string | null }
  | { type: 'map'; text: string; image: string | null; time: number; view: { center: LatLng; zoom: number } }
  | { type: 'order'; text: string; image: string | null; time: number; items: { id: number; text: string }[] }
  | { type: 'wordcloud'; text: string; image: string | null; time: number };

export type AnswerPayload =
  | { choice: number[] }
  | { value: number }
  | { point: LatLng }
  | { order: number[] }
  | { text: string };

export const WORD_MAX = 30;

/**
 * The player's view of `q`. `shuffle(n)` is the display order of an ordering question's items, `ids(n)` their public
 * ids: `ids(n)[i]` names the item whose correct place is `i`. Pass a secret permutation for `ids` and read answers
 * back with `answerFromPublic` and the same permutation.
 */
export function publicQuestion(q: Question, shuffle: (n: number) => number[], ids: (n: number) => number[]): PublicQuestion {
  const common = { text: q.text, image: q.image ?? null, time: q.time };
  switch (q.type) {
    case 'single':
    case 'multi':
    case 'poll':
      return { type: q.type, ...common, options: q.options };
    case 'number':
      return { type: 'number', ...common, unit: q.unit ?? null };
    case 'map':
      return { type: 'map', ...common, view: q.view };
    case 'order':
      return {
        type: 'order',
        ...common,
        items: (() => {
          const id = ids(q.items.length);
          return shuffle(q.items.length).map((i) => ({ id: id[i] ?? -1, text: q.items[i] ?? '' }));
        })(),
      };
    case 'wordcloud':
      return { type: 'wordcloud', ...common };
  }
}

/**
 * A player's raw answer with an ordering question's public ids turned back into places (`ids` as given to
 * `publicQuestion`). An unknown id becomes -1, which `normalizeAnswer` refuses. Other types pass through.
 */
export function answerFromPublic(q: Question, raw: unknown, ids: (n: number) => number[]): unknown {
  if (q.type !== 'order' || !raw || typeof raw !== 'object') return raw;
  const order = (raw as { order?: unknown }).order;
  if (!Array.isArray(order)) return raw;
  const place = new Map(ids(q.items.length).map((id, i) => [id, i]));
  return { ...raw, order: order.map((id: unknown) => (typeof id === 'number' ? (place.get(id) ?? -1) : id)) };
}

/** Permutation of 0..n-1 that differs from the correct order (when n > 1). */
export function shuffledOrder(n: number, random: () => number = Math.random): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  if (n < 2) return order;
  do {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
  } while (order.every((v, i) => v === i));
  return order;
}

/** Validates answer shape against the question type; `null` = rejected. */
export function normalizeAnswer(q: Question, raw: unknown): AnswerPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
  switch (q.type) {
    case 'single':
    case 'poll': {
      const c = a.choice;
      if (!Array.isArray(c) || c.length !== 1 || !isInt(c[0])) return null;
      return c[0] >= 0 && c[0] < q.options.length ? { choice: [c[0]] } : null;
    }
    case 'multi': {
      const c = a.choice;
      if (!Array.isArray(c) || c.length === 0 || !c.every(isInt)) return null;
      const unique = [...new Set(c as number[])].filter((i) => i >= 0 && i < q.options.length);
      return unique.length ? { choice: unique.sort((x, y) => x - y) } : null;
    }
    case 'number':
      return typeof a.value === 'number' && Number.isFinite(a.value) ? { value: a.value } : null;
    case 'map': {
      const p = a.point as Record<string, unknown> | undefined;
      if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number') return null;
      if (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return null;
      return { point: { lat: p.lat, lng: p.lng } };
    }
    case 'order': {
      const o = a.order;
      if (!Array.isArray(o) || o.length !== q.items.length || !o.every(isInt)) return null;
      const seen = new Set(o as number[]);
      return seen.size === q.items.length && [...seen].every((i) => i >= 0 && i < q.items.length)
        ? { order: o as number[] }
        : null;
    }
    case 'wordcloud': {
      if (typeof a.text !== 'string') return null;
      const text = a.text.trim().replace(/\s+/g, ' ').slice(0, WORD_MAX);
      return text ? { text } : null;
    }
  }
}

/** Editor validation; returns an error message or `null`. */
export function questionProblem(q: Question): string | null {
  if (!q.text.trim()) return problems.emptyText;
  if (!(q.time >= 5 && q.time <= 300)) return problems.time;
  switch (q.type) {
    case 'single':
    case 'multi':
    case 'poll':
      if (q.options.length < 2 || q.options.length > 6) return problems.optionCount;
      if (q.options.some((o) => !o.trim())) return problems.emptyOption;
      if (q.type === 'single' && !(q.correct >= 0 && q.correct < q.options.length)) return problems.noCorrect;
      if (q.type === 'multi' && (q.correct.length === 0 || q.correct.some((c) => c < 0 || c >= q.options.length)))
        return problems.noCorrects;
      return null;
    case 'number':
      if (!Number.isFinite(q.correct)) return problems.noNumber;
      if (!(q.tolerance >= 0) || !(q.range > q.tolerance)) return problems.numberRange;
      return null;
    case 'map':
      if (!(q.radiusKm >= 0) || !(q.maxKm > q.radiusKm)) return problems.mapRange;
      return null;
    case 'order':
      if (q.items.length < 3 || q.items.length > 8) return problems.itemCount;
      if (q.items.some((o) => !o.trim())) return problems.emptyItem;
      return null;
    case 'wordcloud':
      return null;
  }
}
