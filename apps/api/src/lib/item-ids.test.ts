import { describe, expect, it } from 'vitest';
import { answerFromPublic, normalizeAnswer, publicQuestion, type Question } from '@hgmk/protocol';
import { idsFor, itemIds } from './item-ids.js';

const key = Buffer.alloc(32, 7);
const order: Question = { type: 'order', text: 'Beaufort', time: 20, speed: false, items: ['calm', 'breeze', 'gale', 'hurricane'] };

describe('ordering item ids', () => {
  it('are a permutation, the same for the same context and key', () => {
    const ids = itemIds(6, 'game:g1:0', key);
    expect([...ids].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(itemIds(6, 'game:g1:0', key)).toEqual(ids);
  });

  it('do not tell an item\'s place: the identity is as rare as chance', () => {
    const identity = Array.from({ length: 240 }, (_, i) => itemIds(4, `game:g:${i}`, key)).filter((ids) => ids.join() === '0,1,2,3').length;
    // A uniform permutation of 4 is the identity 1 time in 24 (10 expected in 240).
    expect(identity).toBeLessThan(30);
    expect(itemIds(4, 'game:g:1', Buffer.alloc(32, 8))).not.toEqual(itemIds(4, 'game:g:1', key));
  });

  it('round-trip: the public view names items by id, and the answer reads back to places', () => {
    const ids = idsFor('practice:q:0');
    const pq = publicQuestion(order, () => [3, 1, 0, 2], ids);
    if (pq.type !== 'order' || order.type !== 'order') throw new Error('not an order question');
    const idOf = new Map(pq.items.map((i) => [i.text, i.id]));
    const raw = { order: order.items.map((t) => idOf.get(t)) };
    expect(normalizeAnswer(order, answerFromPublic(order, raw, ids))).toEqual({ order: [0, 1, 2, 3] });
    expect(normalizeAnswer(order, answerFromPublic(order, { order: [9, 1, 2, 3] }, ids))).toBeNull();
  });
});
