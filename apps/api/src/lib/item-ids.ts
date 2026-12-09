import { createHmac, randomBytes } from 'node:crypto';

/**
 * Public ids of an ordering question's items (`publicQuestion` in @hgmk/protocol): a permutation of 0..n-1 drawn
 * from an HMAC of `context` under a key made at start. The same context gives the same ids for the life of the
 * process (a reload shows the same items), and nothing a player sees tells an id's place. A restart makes new ids:
 * an answer sent across a deploy to a question asked before it is read with the new ones, so deploy between games.
 */
const KEY = randomBytes(32);

export function itemIds(n: number, context: string, key: Buffer = KEY): number[] {
  const ids = Array.from({ length: n }, (_, i) => i);
  let block = Buffer.alloc(0);
  let counter = 0;
  let at = 0;
  const next = () => {
    if (at + 4 > block.length) {
      block = createHmac('sha256', key).update(`${context}#${counter++}`).digest();
      at = 0;
    }
    const value = block.readUInt32BE(at);
    at += 4;
    return value;
  };
  for (let i = n - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  return ids;
}

/** `itemIds` bound to one context, the shape `publicQuestion` and `answerFromPublic` take. */
export const idsFor = (context: string) => (n: number) => itemIds(n, context);
