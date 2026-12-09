import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { ZodType } from 'zod';
import type { Principal } from '../auth/index.js';
import type { Player } from './players.js';
import { http as m } from '../i18n/uk.js';
import { readCookie } from '../auth/crypto.js';

/**
 * Shared by product routes: who is asking (player by browser key or admin by
 * cookie), and errors in one shape (`{detail: {code, message}}`) the SPA shows as is.
 */

export interface RouteDeps {
  pool: Pool;
  /** Admin by session cookie: editor and Arena host (`role`, auth/index.ts `roleOf`). */
  principal(request: FastifyRequest): Promise<Principal | null>;
  /** Player by browser key (`x-hgmk-player`). */
  player(request: FastifyRequest): Promise<Player | null>;
  dataDir: string;
  log: { warn(event: string, fields?: Record<string, unknown>): void; error(event: string, error: unknown): void };
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string = m.notFound) => new HttpError(404, 'not-found', what);

/**
 * Public pages show a player by initials only ("Olena Petrenko" -> "O. P."): results are open to anyone and
 * many players use their real names. The admin sees names in full.
 */
export function shortName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${w.charAt(0).toUpperCase()}.`)
    .join(' ');
}

/** The name filter for this request: identity for the admin, `shortName` for everyone else. */
export async function namer(deps: RouteDeps, request: FastifyRequest): Promise<(name: string) => string> {
  return (await deps.principal(request))?.role === 'admin' ? (n) => n : shortName;
}

export async function requireAdmin(deps: RouteDeps, request: FastifyRequest): Promise<Principal> {
  const p = await deps.principal(request);
  if (!p) throw new HttpError(401, 'unauthorized', m.signIn);
  if (p.role !== 'admin') throw new HttpError(403, 'forbidden', m.adminOnly);
  return p;
}

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    throw new HttpError(400, 'invalid', `${where}${issue?.message ?? m.invalidData}`);
  }
  return result.data;
}

export function sendError(reply: FastifyReply, error: HttpError) {
  return reply.code(error.status).send({ detail: { code: error.code, message: error.message, params: {}, source: 'hgmk' } });
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuidParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw notFound();
  return value;
}

/** The session cookie (auth/sessions.ts): `__Host-hgmk_session` with SECURE_COOKIE, `hgmk_session_sid` without. */
export const SESSION_COOKIE = 'hgmk_session';

/** Read with the parser the sessions use (auth/crypto.ts `readCookie`), so the Origin rule sees every cookie they do. */
export function hasSessionCookie(cookie: string | string[] | undefined): boolean {
  const header = [cookie ?? ''].flat().join('; ');
  return readCookie(header, `__Host-${SESSION_COOKIE}`) !== null || readCookie(header, `${SESSION_COOKIE}_sid`) !== null;
}

/** The provider's signed back-channel calls (auth/index.ts): a signed token in the body, never a cookie. */
const BACK_CHANNEL = /^\/api\/account\/[^/]+\/(?:logout|erase|export)$/;
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The CSRF rule: a state-changing `/api/*` call that carries the session cookie comes from the site's own origin.
 * SameSite=Lax alone would let a sibling subdomain (same site, other origin) post with an admin's cookie. Players
 * send their key in `x-hgmk-player`, never a cookie, so the rule does not touch them.
 */
/** The path the router matches: percent-escapes decoded (`/%61pi/x` reaches `/api/x`); a bad escape stays as sent. */
function decodedPath(url: string): string {
  const raw = url.split('?')[0] ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function foreignWrite(request: { method: string; url: string; headers: { origin?: string | undefined; cookie?: string | undefined } }, siteOrigin: string): boolean {
  if (SAFE.has(request.method)) return false;
  const path = decodedPath(request.url);
  if (!path.startsWith('/api/') || BACK_CHANNEL.test(path)) return false;
  return hasSessionCookie(request.headers.cookie) && request.headers.origin !== siteOrigin;
}

/** The Arena host socket's check: the same `role` as every admin route. Anyone else hosts nothing. */
export function arenaHost(principalOf: (cookie: string) => Promise<Principal | null>) {
  return async (cookie: string): Promise<{ userId: string } | null> => {
    const p = await principalOf(cookie);
    return p?.role === 'admin' ? { userId: p.userId } : null;
  };
}
