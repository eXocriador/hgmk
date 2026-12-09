import type { Server as HttpServer } from 'node:http';
import type { Pool } from 'pg';
import type { Principal } from '../auth/index.js';
import { questionSchema } from '../routes/arena.js';
import { arenaHost } from '../routes/context.js';
import { playerByToken } from '../routes/players.js';
import { Arena, type ArenaDeps } from './socket.js';
import { pgGameStore } from './store.js';

/**
 * The live game on the HTTP server: the host is whoever the session cookie makes an admin (the same `role` as every
 * admin route), a player is whoever the browser key names, and a cookie-carrying handshake comes from `siteUrl`.
 */
export function startArena(
  server: HttpServer,
  o: { pool: Pool; siteUrl: string; principal: (cookie: string) => Promise<Principal | null>; log: ArenaDeps['log'] },
): Arena {
  const { pool } = o;
  return new Arena(server, {
    origin: new URL(o.siteUrl).origin,
    store: pgGameStore(pool),
    host: arenaHost(o.principal),
    player: (token) => playerByToken({ pool }, token),
    loadQuiz: async (id) => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { rows } = await pool.query<{ title: string; questions: unknown[] }>('SELECT title, questions FROM quizzes WHERE id = $1', [id]);
      const row = rows[0];
      if (!row) return null;
      const questions = row.questions.map((q) => questionSchema.parse(q));
      return { title: row.title, questions };
    },
    log: o.log,
  });
}
