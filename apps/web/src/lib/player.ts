import { PLAYER_TOKEN } from '@hgmk/protocol';

/**
 * Player profile key lives in localStorage: after reload or a new QR scan the
 * person is the same. A private window without storage keeps the key in memory
 * until the tab closes.
 */

const KEY = 'hgmk.player';
let memory: string | null = null;

export function playerToken(): string | null {
  try {
    const t = localStorage.getItem(KEY);
    if (t && PLAYER_TOKEN.test(t)) return t;
  } catch {
    /* storage unavailable */
  }
  return memory;
}

export function setPlayerToken(token: string | null): void {
  memory = token;
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    /* stays in memory */
  }
}
