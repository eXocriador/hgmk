import { ARENA_NAMESPACE, type Ack, type ClientEvents, type ServerEvents } from '@hgmk/protocol';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { common as c } from '../i18n/uk.arena';
import { playerToken } from './player';

/**
 * Arena client. The server knows a player by profile key (`auth.player`, from
 * localStorage), which also brings them back into the same game after reload.
 * The key is read at handshake, so the socket opens only AFTER the profile
 * exists. The host is known by the sign-in cookie.
 */

export type ArenaSocket = Socket<ServerEvents, ClientEvents>;

export function connectArena(): ArenaSocket {
  return io(ARENA_NAMESPACE, {
    path: '/api/socket',
    auth: { player: playerToken() },
    transports: ['websocket', 'polling'],
    withCredentials: true,
  });
}

/** socket.io ack as a promise; timeout so a button never hangs forever. */
export function call<T>(emit: (ack: (r: Ack<T>) => void) => void, ms = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(c.noAnswer)), ms);
    emit((r) => {
      clearTimeout(timer);
      if (r.ok) resolve(r.data);
      else reject(new Error(r.error));
    });
  });
}

/** Socket for the component's lifetime; `enabled: false` = don't open yet. */
export function useArenaSocket(enabled = true): { socket: ArenaSocket | null; connected: boolean } {
  const [socket, setSocket] = useState<ArenaSocket | null>(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const s = connectArena();
    setSocket(s);
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    return () => {
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [enabled]);
  return { socket, connected };
}

/**
 * Seconds to `deadline` by the SERVER clock: `serverNow` in the snapshot gives
 * the offset, so a phone with a wrong clock sees the same countdown.
 */
export function useCountdown(deadline: number | null, serverNow: number): number | null {
  const offset = useRef(0);
  useEffect(() => {
    offset.current = serverNow - Date.now();
  }, [serverNow]);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - (Date.now() + offset.current)) / 1000)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [deadline]);
  return left;
}

export function rememberPin(pin: string | null) {
  try {
    if (pin) sessionStorage.setItem('hgmk.pin', pin);
    else sessionStorage.removeItem('hgmk.pin');
  } catch {
    /* private window */
  }
}

export function rememberedPin(): string | null {
  try {
    return sessionStorage.getItem('hgmk.pin');
  } catch {
    return null;
  }
}
