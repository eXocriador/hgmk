import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccountData } from './account-data.js';
import { createAuth } from './auth/index.js';
import type { AuthConfig } from './env.js';
import { readEnv } from './env.js';
import { buildServer } from './server.js';
import { freshDatabase, testDatabaseUrl } from './testing/db.js';
import { startIssuer, type TestIssuer } from './testing/issuer.js';

/**
 * The identity provider's signed erase and export requests (OIDC_ACCOUNT_EVENTS) through the sign-in module's
 * routes, against a real Postgres and an in-process test issuer. Skipped without TEST_DATABASE_URL.
 */

const BASE = 'http://127.0.0.1:3000';
const NAME = 'idp';
const EVENTS = 'https://events.example.com/account-';

type Who = 'ann' | 'bob';

describe.skipIf(!testDatabaseUrl)('account data (provider erase and export)', () => {
  let db: Awaited<ReturnType<typeof freshDatabase>>;
  let pool: Awaited<ReturnType<typeof freshDatabase>>['pool'];
  let issuer: TestIssuer;
  let app: ReturnType<typeof buildServer>;
  const sub = (email: string) => `sub-${email}`;
  /** A signed request for `email`'s subject; `clientId` other than ours is a token for another service. */
  const accountToken = (email: string, clientId: string, kind: 'erase' | 'export', over: { typ?: string; claims?: Record<string, unknown> } = {}) =>
    issuer.signAccountToken(sub(email), `${EVENTS}${kind}`, { ...over, claims: { aud: clientId, ...over.claims } });
  const ids: Record<Who, string> = { ann: '', bob: '' };
  let playerId = '';

  const post = (kind: 'erase' | 'export', token: string) =>
    app.inject({
      method: 'POST',
      url: `/api/account/${NAME}/${kind}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ account_token: token }).toString(),
    });

  const q = async (sql: string, params: unknown[]) => (await pool.query<{ id: string }>(sql, params)).rows[0]?.id ?? '';

  async function seed(name: Who, sub: string) {
    const u = await q('INSERT INTO users (email, email_verified, subject) VALUES ($1, true, $2) RETURNING id', [`${name}@example.com`, sub]);
    ids[name] = u;
    await q(`INSERT INTO account_sessions (token_hash, user_id, level, refresh_token, expires_at) VALUES ($1, $2, 'admin', '\\x00', now() + interval '1 day') RETURNING id`, [`t-${name}`, u]);
    await q(`INSERT INTO quizzes (title, created_by) VALUES ('Quiz ${name}', $1) RETURNING id`, [u]);
    await q(`INSERT INTO posts (title, created_by) VALUES ('Post ${name}', $1) RETURNING id`, [u]);
    const file = await q(`INSERT INTO files (name, mime, size, created_by) VALUES ('${name}.pdf', 'application/pdf', 7, $1) RETURNING id`, [u]);
    await q(`INSERT INTO materials (specialty, course, subject, title, file_id, created_by) VALUES ('law', 1, 'Civil', 'Mat ${name}', $1, $2) RETURNING id`, [file, u]);
    await q(`INSERT INTO games (title, mode, pin, questions, status, host_id) VALUES ('Game ${name}', 'solo', $1, '[]', 'finished', $2) RETURNING id`, [name === 'ann' ? '111111' : '222222', u]);
  }

  const n = async (sql: string, id: string) => (await pool.query<{ n: number }>(sql, [id])).rows[0]!.n;
  const mine = (id: string) =>
    n(
      `SELECT ((SELECT count(*) FROM users WHERE id = $1) + (SELECT count(*) FROM account_sessions WHERE user_id = $1)
        + (SELECT count(*) FROM quizzes WHERE created_by = $1) + (SELECT count(*) FROM posts WHERE created_by = $1)
        + (SELECT count(*) FROM files WHERE created_by = $1) + (SELECT count(*) FROM materials WHERE created_by = $1)
        + (SELECT count(*) FROM games WHERE host_id = $1))::int AS n`,
      id,
    );

  beforeAll(async () => {
    db = await freshDatabase();
    pool = db.pool;
    issuer = await startIssuer({ clientId: 'portal' });
    await seed('ann', sub('ann@example.com'));
    await seed('bob', sub('bob@example.com'));
    // ann also has a quiz students played, in a game she hosted that they joined.
    const played = await q(`INSERT INTO quizzes (title, created_by) VALUES ('Played ann', $1) RETURNING id`, [ids.ann]);
    const game = await q(`INSERT INTO games (title, quiz_id, mode, pin, questions, status, host_id) VALUES ('Joined ann', $1, 'solo', '333333', '[]', 'finished', $2) RETURNING id`, [played, ids.ann]);
    await q(`INSERT INTO game_players (game_id, name) VALUES ($1, 'Kid') RETURNING id`, [game]);
    // A player is anonymous: no link to an account, so an account erase never reaches it.
    playerId = await q(`INSERT INTO players (token_hash, name, color, avatar) VALUES ('\\x01', 'Kid', 'sky', 'fox') RETURNING id`, []);
    const env = readEnv({ APP_VERSION: 't', NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(32), ADMIN_TOKEN: 't'.repeat(32), SITE_URL: BASE });
    const config: AuthConfig = {
      mode: 'oidc',
      issuer: issuer.url,
      clientId: issuer.clientId,
      clientSecret: issuer.clientSecret,
      name: NAME,
      label: 'Test',
      scopes: 'openid email profile',
      levelClaim: 'level',
      adminEmails: [],
      accountEvents: EVENTS,
      allowHttp: true,
    };
    const auth = createAuth({ config, pool, baseUrl: BASE, secret: 'x'.repeat(48), secureCookie: false, sessionDays: 30, cookieName: 'hgmk_session', accountData: createAccountData(pool), log: () => {} });
    app = buildServer({ env, checks: {}, auth, logger: false });
  });

  afterAll(async () => {
    await app?.close();
    await issuer?.close();
    await db?.drop();
  });

  it('every key into users cascades or nulls: a new owner table must be covered here', async () => {
    const { rows } = await pool.query<{ t: string; c: string; rule: string }>(
      `SELECT cl.relname AS t, a.attname AS c, k.confdeltype AS rule
         FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid
         JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY(k.conkey)
        WHERE k.contype = 'f' AND k.confrelid = 'users'::regclass ORDER BY 1, 2`,
    );
    // c = CASCADE, n = SET NULL; the authored rows are portal content and stay without the id.
    expect(rows.map((r) => `${r.t}.${r.c}:${r.rule}`)).toEqual([
      'account_sessions.user_id:c', 'files.created_by:n', 'games.host_id:n', 'materials.created_by:n', 'posts.created_by:n', 'quizzes.created_by:n',
    ]);
    expect(await mine(ids.ann)).toBe(9);
  });

  it('refuses a bad, wrong-kind or foreign token and erases nothing', async () => {
    expect((await post('erase', 'bad')).statusCode).toBe(400);
    expect((await post('erase', accountToken('ann@example.com', 'portal', 'erase', { typ: 'JWT' }))).statusCode).toBe(400);
    expect((await post('erase', accountToken('ann@example.com', 'other-service', 'erase'))).statusCode).toBe(400);
    expect((await post('erase', accountToken('ann@example.com', 'portal', 'export'))).statusCode).toBe(400);
    expect((await post('export', 'bad')).statusCode).toBe(400);
    expect(await mine(ids.ann)).toBe(9);
  });

  it('takes a token once', async () => {
    const token = accountToken('ann@example.com', 'portal', 'export');
    expect((await post('export', token)).statusCode).toBe(200);
    expect((await post('export', token)).statusCode).toBe(400);
  });

  it('exports the account and what it authored, nothing of the other person, no session', async () => {
    const response = await post('export', accountToken('ann@example.com', 'portal', 'export'));
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.user).toMatchObject({ id: ids.ann, email: 'ann@example.com' });
    for (const key of ['posts', 'files', 'materials']) expect(body.authored[key], key).toHaveLength(1);
    for (const key of ['quizzes', 'games']) expect(body.authored[key], key).toHaveLength(2);
    const text = JSON.stringify(body);
    expect(text).not.toContain(ids.bob);
    expect(text).not.toContain('bob');
    expect(text).not.toContain('t-ann');
  });

  it('erases the account and what nobody else took part in, unlinks the rest, leaves the other person and players whole, and is idempotent', async () => {
    const response = await post('erase', accountToken('ann@example.com', 'portal', 'erase'));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ erased: true });
    expect(await mine(ids.ann)).toBe(0);
    const titled = (table: string, title: string) => n(`SELECT count(*)::int AS n FROM ${table} WHERE title = $1`, title);
    // Nobody played, joined or interacted: gone.
    for (const [table, title] of [['quizzes', 'Quiz ann'], ['games', 'Game ann'], ['posts', 'Post ann']]) expect(await titled(table!, title!), title).toBe(0);
    // Played by students: stays, without the author.
    expect(await n(`SELECT count(*)::int AS n FROM quizzes WHERE title = 'Played ann' AND created_by IS NULL AND $1::text IS NOT NULL`, 'x')).toBe(1);
    expect(await n(`SELECT count(*)::int AS n FROM games g WHERE title = 'Joined ann' AND host_id IS NULL AND quiz_id IS NOT NULL AND $1::text IS NOT NULL`, 'x')).toBe(1);
    expect(await n(`SELECT count(*)::int AS n FROM game_players WHERE name = 'Kid' AND $1::text IS NOT NULL`, 'x')).toBe(1);
    for (const [table, title] of [['files', 'ann.pdf'], ['materials', 'Mat ann']])
      expect(await n(`SELECT count(*)::int AS n FROM ${table} WHERE ${table === 'files' ? 'name' : 'title'} = $1 AND created_by IS NULL`, title!), title).toBe(1);
    expect(await mine(ids.bob)).toBe(7);
    expect(await n('SELECT count(*)::int AS n FROM players WHERE id = $1', playerId)).toBe(1);
    for (const email of ['ann@example.com', 'nobody@example.com']) {
      const again = await post('erase', accountToken(email, 'portal', 'erase'));
      expect(again.statusCode, email).toBe(200);
      expect(again.json()).toEqual({ erased: true });
    }
  });

  it('is open without a session or Origin: the token is the guard', async () => {
    const response = await app.inject({ method: 'POST', url: `/api/account/${NAME}/erase`, payload: {} });
    expect(response.statusCode).toBe(400);
  });
});
