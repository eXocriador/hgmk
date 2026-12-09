import type { AnswerPayload, LatLng, Question } from './questions.js';
import { UNSCORED } from './questions.js';

/**
 * Points = accuracy 0..1 (partial for number, map and ordering, unlike Kahoot
 * where only speed counts) times a speed factor, only if the question enables
 * it: instant answer = full, last second = half.
 * "multi: (hits - misses) / correct" is from Razzia (github.com/Ralex91/Rahoot,
 * MIT), BALANCED mode.
 */

export const MAX_POINTS = 1000;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Linear: <= full -> 1, >= zero -> 0. */
function falloff(error: number, full: number, zero: number): number {
  if (error <= full) return 1;
  if (error >= zero) return 0;
  return 1 - (error - full) / (zero - full);
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Share of pairs in correct relative order (normalised Kendall tau). */
export function orderAccuracy(order: number[]): number {
  const n = order.length;
  if (n < 2) return 1;
  let good = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (order[i]! < order[j]!) good++;
  return good / ((n * (n - 1)) / 2);
}

/** Accuracy 0..1, or `null` for questions with no right answer. */
export function accuracy(q: Question, a: AnswerPayload): number | null {
  if (UNSCORED.has(q.type)) return null;
  switch (q.type) {
    case 'single':
      return 'choice' in a && a.choice.length === 1 && a.choice[0] === q.correct ? 1 : 0;
    case 'multi': {
      if (!('choice' in a)) return 0;
      const hit = a.choice.filter((c) => q.correct.includes(c)).length;
      const miss = a.choice.length - hit;
      return clamp01((hit - miss) / q.correct.length);
    }
    case 'number':
      return 'value' in a ? falloff(Math.abs(a.value - q.correct), q.tolerance, q.range) : 0;
    case 'map':
      return 'point' in a ? falloff(haversineKm(a.point, q.correct), q.radiusKm, q.maxKm) : 0;
    case 'order':
      return 'order' in a ? orderAccuracy(a.order) : 0;
    default:
      return null;
  }
}

/** Speed factor: 1 at start, 0.5 at the last millisecond. */
export function speedFactor(elapsedMs: number, limitSec: number): number {
  return 1 - 0.5 * clamp01(elapsedMs / (limitSec * 1000));
}

export interface Scored {
  /** `null` = question with no right answer. */
  accuracy: number | null;
  points: number;
}

export function score(q: Question, a: AnswerPayload, elapsedMs: number): Scored {
  const acc = accuracy(q, a);
  if (acc === null) return { accuracy: null, points: 0 };
  const factor = q.speed ? speedFactor(elapsedMs, q.time) : 1;
  return { accuracy: acc, points: Math.round(MAX_POINTS * acc * factor) };
}

/** "Correct" on the player screen: near-full accuracy. */
export const isCorrect = (acc: number | null) => acc !== null && acc >= 0.999;
