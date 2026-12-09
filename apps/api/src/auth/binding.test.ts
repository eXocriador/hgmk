import { generateKeyPairSync, sign } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthConfig, Env } from '../env.js';
import { readEnv } from '../env.js';
import { buildServer } from '../server.js';
import { freshDatabase, testDatabaseUrl } from '../testing/db.js';
import { createAuth } from './index.js';
import { verifiedPayload, type Key } from './jwt.js';
import { cookie, openRefresh, sealRefresh, sha256hex } from './crypto.js';

const BASE = 'http://127.0.0.1:3000';
const env: Env = readEnv({ NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(48), ADMIN_TOKEN: 't'.repeat(32), SITE_URL: BASE });
const token = (t: string): AuthConfig => ({ mode: 'token', token: t, email: 'admin@example.com' });

describe('ES256 ID tokens', () => {
  it('a P-256 signature verifies against its key and fails against another', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey;
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const input = `${b64({ alg: 'ES256', kid: 'k1' })}.${b64({ sub: 's' })}`;
    const jws = `${input}.${sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    const keyOf = (key: Key['key']) => async (kid: string) => (kid === 'k1' ? { key, kty: 'EC' } : null);
    expect(await verifiedPayload(jws, keyOf(publicKey))).toEqual({ sub: 's' });
    expect(await verifiedPayload(jws, keyOf(other))).toBeNull();
  });
});

describe.skipIf(!testDatabaseUrl)('a session ends with the secret, the token or the mode it was made under', () => {
  let db: Awaited<ReturnType<typeof freshDatabase>>;
  beforeAll(async () => {
    db = await freshDatabase();
  });
  afterAll(async () => {
    await db?.drop();
  });

  const app = (config: AuthConfig, secret = 's'.repeat(48)) =>
    buildServer({ env, checks: {}, logger: false, auth: createAuth({ config, pool: db.pool, baseUrl: BASE, secret, secureCookie: false, sessionDays: 30, cookieName: 'hgmk_session', log: () => undefined }) });

  async function signedCookie(): Promise<string> {
    const a = app(token('a'.repeat(32)));
    const res = await a.inject({ method: 'POST', url: '/api/account/sign-in/token', headers: { origin: BASE, 'content-type': 'application/json' }, payload: { token: 'a'.repeat(32) } });
    expect(res.statusCode).toBe(200);
    return String(res.headers['set-cookie']).split(';')[0]!;
  }
  const me = async (a: ReturnType<typeof app>, cookie: string) => (await a.inject({ method: 'GET', url: '/api/account/me', headers: { cookie } })).json().user;

  it('the same settings keep it', async () => {
    const cookie = await signedCookie();
    expect(await me(app(token('a'.repeat(32))), cookie)).toMatchObject({ level: 'owner' });
  });

  it('a new ADMIN_TOKEN ends it', async () => {
    const cookie = await signedCookie();
    expect(await me(app(token('b'.repeat(32))), cookie)).toBeNull();
  });

  it('a new SESSION_SECRET ends it', async () => {
    const cookie = await signedCookie();
    expect(await me(app(token('a'.repeat(32)), 'n'.repeat(48)), cookie)).toBeNull();
  });

  it('AUTH_MODE=oidc ends a token session', async () => {
    const cookie = await signedCookie();
    const oidc: AuthConfig = { mode: 'oidc', issuer: 'http://127.0.0.1:9', clientId: 'c', clientSecret: 's', name: 'oidc', label: 'x', scopes: 'openid', levelClaim: 'level', adminEmails: [], accountEvents: null, allowHttp: true };
    expect(await me(app(oidc), cookie)).toBeNull();
  });
});

// Sessions issued before this module (the earlier sign-in library) must stay valid: the same cookie name, the same
// `account_sessions` row, and a refresh token sealed under the same key derivation.
describe('compatibility with sessions issued before the port', () => {
  it('opens a refresh token sealed by the earlier library (golden vector)', () => {
    const sealed = Buffer.from('60a49fd0275042ea42d14f89e7ba972a9ae97ea0913d01c9569f9c51c3ed71e0f322fda348bd0234ccffa9e1aed08819cb65bc5d00eab4', 'hex');
    expect(openRefresh('golden-secret-'.padEnd(48, 'x'), '6f1c2a54-8d3e-4b7a-9c10-2e5f7a8b9c0d', sealed)).toBe('refresh-token-from-provider');
  });

  it('names the session cookie __Host-hgmk_session (hgmk_session_sid without Secure)', () => {
    expect(cookie('__Host-hgmk_session', 'v', 1, true)).toBe('__Host-hgmk_session=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=1; Secure');
  });
});

describe.skipIf(!testDatabaseUrl)('a session row written before the port', () => {
  let db: Awaited<ReturnType<typeof freshDatabase>>;
  beforeAll(async () => {
    db = await freshDatabase();
  });
  afterAll(async () => {
    await db?.drop();
  });

  it('signs in with its cookie as the same admin', async () => {
    const secret = 's'.repeat(48);
    const [user] = (await db.pool.query<{ id: string }>(`INSERT INTO users (email, email_verified, subject) VALUES ('host@example.com', true, 'sub-host') RETURNING id`)).rows;
    const id = '6f1c2a54-8d3e-4b7a-9c10-2e5f7a8b9c0d';
    const raw = 'opaque-cookie-value';
    // The row as the earlier library wrote it: level from the provider, the sealed refresh token, re-check due in 10 min.
    await db.pool.query(
      `INSERT INTO account_sessions (id, token_hash, user_id, level, refresh_token, expires_at)
       VALUES ($1, $2, $3, 'admin', $4, now() + interval '30 days')`,
      [id, sha256hex(raw), user!.id, sealRefresh(secret, id, 'refresh-token')],
    );
    const oidc: AuthConfig = { mode: 'oidc', issuer: 'http://127.0.0.1:9', clientId: 'c', clientSecret: 's', name: 'idp', label: 'x', scopes: 'openid', levelClaim: 'level', adminEmails: [], accountEvents: null, allowHttp: true };
    const a = buildServer({ env, checks: {}, logger: false, auth: createAuth({ config: oidc, pool: db.pool, baseUrl: BASE, secret, secureCookie: true, sessionDays: 30, cookieName: 'hgmk_session', log: () => undefined }) });
    const res = await a.inject({ method: 'GET', url: '/api/account/me', headers: { cookie: `__Host-hgmk_session=${raw}` } });
    expect(res.json().user).toMatchObject({ id: user!.id, email: 'host@example.com', level: 'admin', role: 'admin', sessionId: id });
  });
});
