import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isAvatar, isColor, NAME_MAX, PLAYER_HEADER, PLAYER_TOKEN, type AvatarKey, type ColorKey } from '@hgmk/protocol';
import { rm } from 'node:fs/promises';
import { HttpError, parse, type RouteDeps } from './context.js';
import { mediaFile } from './media.js';
import { clientKey, trimLimits } from '../lib/client-key.js';
import { players as m } from '../i18n/uk.js';

/** What a deleted player is called in finished games. */
export const DELETED_NAME = m.deletedName;

/**
 * A player is a `players` row plus a secret key in the browser, sent as the
 * `x-hgmk-player` header (HTTP) and `auth.player` (socket). The DB keeps only
 * its sha256, so a DB leak can't sign into someone's profile.
 */

export interface Player {
  id: string;
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
}

const hash = (token: string) => createHash('sha256').update(token).digest();

/** Unknown or malformed key -> `null`, no error. */
export async function playerByToken(deps: Pick<RouteDeps, 'pool'>, token: unknown): Promise<Player | null> {
  if (typeof token !== 'string' || !PLAYER_TOKEN.test(token)) return null;
  const { rows } = await deps.pool.query<Player>(
    `UPDATE players SET seen_at = now() WHERE token_hash = $1 RETURNING id, name, color, avatar`,
    [hash(token)],
  );
  return rows[0] ?? null;
}

export const playerOf = (deps: Pick<RouteDeps, 'pool'>, request: FastifyRequest) => playerByToken(deps, request.headers[PLAYER_HEADER]);

export async function requirePlayer(deps: RouteDeps, request: FastifyRequest): Promise<Player> {
  const p = await deps.player(request);
  if (!p) throw new HttpError(401, 'no-player', m.pickName);
  return p;
}

const lookBody = z.object({
  name: z.string().trim().min(2, m.nameMin).max(NAME_MAX),
  color: z.string().refine(isColor, m.unknownColor),
  avatar: z.string().refine(isAvatar, m.unknownAvatar),
});

/**
 * Per-IP cap on profile creation. A whole classroom behind the college NAT
 * scans the QR at once, so it's high: it stops scripts, not people.
 */
const CREATE_LIMIT = { max: 300, windowMs: 10 * 60_000 };
const created = new Map<string, number[]>();
/** Counts by `clientKey` (an IPv6 /64), so fresh addresses of one subscriber share one budget. */
export function allowCreate(ip: string, now = Date.now()): boolean {
  const key = clientKey(ip);
  const recent = (created.get(key) ?? []).filter((t) => now - t < CREATE_LIMIT.windowMs);
  if (recent.length >= CREATE_LIMIT.max) return false;
  recent.push(now);
  created.delete(key);
  created.set(key, recent);
  trimLimits(created, 5000, (hits) => hits.every((t) => now - t >= CREATE_LIMIT.windowMs));
  return true;
}

/** Portal sections with content; empty ones are hidden from the menu. */
async function sections(deps: RouteDeps) {
  const { rows } = await deps.pool.query<{ news: boolean; events: boolean; info: boolean; materials: boolean; practice: boolean; games: boolean; play: boolean; past: boolean; valentines: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM posts) AS news,
            EXISTS (SELECT 1 FROM events WHERE coalesce(ends_at, starts_at) >= now() - interval '30 days') AS events,
            EXISTS (SELECT 1 FROM pages) AS info,
            EXISTS (SELECT 1 FROM materials) AS materials,
            EXISTS (SELECT 1 FROM quizzes WHERE published AND practice) AS practice,
            EXISTS (SELECT 1 FROM games WHERE status = 'finished' AND started_at IS NOT NULL) AS games,
            EXISTS (SELECT 1 FROM play_event) AS play,
            EXISTS (SELECT 1 FROM play_runs) AS past,
            EXISTS (SELECT 1 FROM valentine_box WHERE opens_at <= now() AND closes_at > now()) AS valentines`,
  );
  return rows[0]!;
}

export function playerRoutes(app: FastifyInstance, deps: RouteDeps, openLobbies: () => { pin: string }[] = () => []) {
  app.get('/api/me', async (request) => {
    const [player, principal, open] = await Promise.all([deps.player(request), deps.principal(request), sections(deps)]);
    // PINs of open lobbies: the SPA sends a newcomer from root straight into the game if there's one.
    return { player, admin: principal?.role === 'admin', sections: open, live: openLobbies().map((l) => l.pin) };
  });

  /** New profile. The key is returned ONCE; the SPA stores it in localStorage. */
  app.post('/api/players', async (request) => {
    const body = parse(lookBody, request.body);
    if (!allowCreate(request.ip)) throw new HttpError(429, 'too-many', m.tooMany);
    const token = randomBytes(32).toString('base64url');
    const { rows } = await deps.pool.query<Player>(
      `INSERT INTO players (token_hash, name, color, avatar) VALUES ($1, $2, $3, $4) RETURNING id, name, color, avatar`,
      [hash(token), body.name, body.color, body.avatar],
    );
    return { token, player: rows[0]! };
  });

  app.put('/api/me', async (request) => {
    const p = await requirePlayer(deps, request);
    const body = parse(lookBody, request.body);
    const { rows } = await deps.pool.query<Player>(
      `UPDATE players SET name = $2, color = $3, avatar = $4 WHERE id = $1 RETURNING id, name, color, avatar`,
      [p.id, body.name, body.color, body.avatar],
    );
    return { player: rows[0]! };
  });

  /** Forecasts, solo runs and valentines go by cascade; the game archive keeps points and avatar, the name is replaced. */
  app.delete('/api/me', async (request) => {
    const p = await requirePlayer(deps, request);
    await deps.pool.query('UPDATE game_players SET name = $2 WHERE player_id = $1', [p.id, DELETED_NAME]);
    const { rows } = await deps.pool.query<{ id: string; media_ext: string }>(
      'SELECT id, media_ext FROM valentines WHERE player_id = $1 AND media_ext IS NOT NULL',
      [p.id],
    );
    await deps.pool.query('DELETE FROM players WHERE id = $1', [p.id]);
    await Promise.all(rows.map((v) => rm(mediaFile(deps.dataDir, v.id, v.media_ext), { force: true })));
    return { ok: true };
  });

  /** Games played, for profile and home. */
  app.get('/api/me/stats', async (request) => {
    const p = await requirePlayer(deps, request);
    const { rows } = await deps.pool.query<{ games: number; points: number; wins: number; best: number | null; forecasts: number; practice: number }>(
      `SELECT (SELECT count(*)::int FROM game_players gp JOIN games g ON g.id = gp.game_id
                WHERE gp.player_id = $1 AND g.status = 'finished') AS games,
              (SELECT coalesce(sum(gp.points), 0)::int FROM game_players gp JOIN games g ON g.id = gp.game_id
                WHERE gp.player_id = $1 AND g.status = 'finished') AS points,
              (SELECT count(*)::int FROM game_players gp JOIN games g ON g.id = gp.game_id
                WHERE gp.player_id = $1 AND g.status = 'finished' AND gp.rank = 1) AS wins,
              (SELECT min(gp.rank) FROM game_players gp JOIN games g ON g.id = gp.game_id
                WHERE gp.player_id = $1 AND g.status = 'finished') AS best,
              (SELECT count(*)::int FROM forecasts WHERE player_id = $1) AS forecasts,
              (SELECT count(*)::int FROM practice_runs WHERE player_id = $1) AS practice`,
      [p.id],
    );
    return rows[0]!;
  });
}
