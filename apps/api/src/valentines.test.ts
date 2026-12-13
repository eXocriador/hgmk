import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fastifyMultipart from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readEnv } from './env.js';
import type { RouteDeps } from './routes/context.js';
import { homeRoutes } from './routes/home.js';
import { playerOf, playerRoutes } from './routes/players.js';
import { resetValentineLimits, valentineRoutes } from './routes/valentines.js';
import { buildServer } from './server.js';
import { testDatabaseUrl } from './testing/db.js';

/**
 * The valentine box against a real Postgres: validation, the moderation gate, and anonymity. Skipped without
 * TEST_DATABASE_URL (`deploy.sh test`, DB_TESTS); THE DATABASE IS WIPED.
 */

const url = testDatabaseUrl ?? undefined;
const MIGRATIONS = new URL('../db/migrations/', import.meta.url).pathname;
const up = (file: string) => {
  const sql = readFileSync(file, 'utf8');
  return sql.slice(sql.indexOf('-- migrate:up'), sql.indexOf('-- migrate:down'));
};

const ADMIN = 'x-test-admin';
const SECRET = 'Taras Secretenko';

function form(fields: Record<string, string>, file?: { name: string; type: string; data: Buffer }) {
  const boundary = '----hgmk' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  if (file)
    parts.push(
      Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="media"; filename="${file.name}"\r\ncontent-type: ${file.type}\r\n\r\n`),
      file.data,
      Buffer.from('\r\n'),
    );
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 20]),
  Buffer.from('Exif\0\0GPS46.63NE\0\0', 'latin1'),
  Buffer.from([0xff, 0xda, 0, 4, 1, 2]),
  Buffer.from('PIXELS', 'latin1'),
  Buffer.from([0xff, 0xd9]),
]);

describe.skipIf(!url)('valentine box', () => {
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  const dataDir = mkdtempSync(join(tmpdir(), 'hgmk-val-'));
  let app: FastifyInstance;
  let ann: string;
  let bob: string;

  const deps: RouteDeps = {
    pool,
    principal: async (request) => (request.headers[ADMIN] ? { role: 'admin', userId: 'u1', email: 'a@x', sessionId: 's', level: 'admin' } as never : null),
    player: (request) => playerOf({ pool }, request),
    dataDir,
    log: { warn() {}, error() {} },
  };

  const as = (token: string | null, admin = false) => ({ ...(token ? { 'x-hgmk-player': token } : {}), ...(admin ? { [ADMIN]: '1' } : {}) });
  const drop = (token: string, fields: Record<string, string>, file?: Parameters<typeof form>[1]) => {
    const f = form({ to: '', body: '', anonymous: '1', link: '', ...fields }, file);
    return app.inject({ method: 'POST', url: '/api/valentines', payload: f.payload, headers: { ...f.headers, ...as(token) } });
  };
  const openBox = (open: boolean) =>
    pool.query(
      open
        ? `UPDATE valentine_box SET opens_at = now() - interval '1 day', closes_at = now() + interval '1 day'`
        : 'UPDATE valentine_box SET opens_at = NULL, closes_at = NULL',
    );

  beforeAll(async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) await pool.query(up(join(MIGRATIONS, f)));
    const env = readEnv({ APP_VERSION: 't', NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(32), ADMIN_TOKEN: 't'.repeat(32) });
    app = buildServer({
      env,
      checks: {},
      auth: null,
      logger: false,
      routes: (s) => {
        void s.register(fastifyMultipart, { limits: { fileSize: 30 * 1024 * 1024, files: 1, fields: 5 } });
        playerRoutes(s, deps);
        homeRoutes(s, deps, () => []);
        valentineRoutes(s, deps);
      },
    });
    const make = async (name: string) =>
      (await app.inject({ method: 'POST', url: '/api/players', payload: { name, color: 'sky', avatar: 'fox' } })).json<{ token: string }>().token;
    ann = await make(SECRET);
    bob = await make('Bob Open');
  });

  beforeEach(() => resetValentineLimits());

  afterAll(async () => {
    await app?.close();
    await pool.end();
  });

  it('is closed by default: no menu item, no home block, drops refused', async () => {
    const me = (await app.inject({ url: '/api/me', headers: as(ann) })).json();
    expect(me.sections.valentines).toBe(false);
    expect((await app.inject({ url: '/api/home' })).json().valentines).toBeNull();
    expect((await drop(ann, { body: 'hi' })).statusCode).toBe(403);
  });

  it('opens by the admin dates; only the admin sets them', async () => {
    const dates = { opensAt: new Date(Date.now() - 3600_000).toISOString(), closesAt: new Date(Date.now() + 3600_000).toISOString() };
    expect((await app.inject({ method: 'PUT', url: '/api/admin/valentines/box', payload: dates, headers: as(ann) })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: '/api/admin/valentines/box', payload: { opensAt: dates.closesAt, closesAt: dates.opensAt }, headers: as(null, true) })).statusCode).toBe(400);
    const r = await app.inject({ method: 'PUT', url: '/api/admin/valentines/box', payload: dates, headers: as(null, true) });
    expect(r.json().box.open).toBe(true);
    expect((await app.inject({ url: '/api/me', headers: as(ann) })).json().sections.valentines).toBe(true);
  });

  it('validates the drop', async () => {
    await openBox(true);
    const anon = await app.inject({ method: 'POST', url: '/api/valentines', ...form({ body: 'x' }) });
    expect(anon.statusCode).toBe(401);
    expect((await drop(ann, {})).statusCode).toBe(400);
    expect((await drop(ann, { body: 'x'.repeat(1001) })).statusCode).toBe(400);
    expect((await drop(ann, { body: 'hi', to: 'y'.repeat(61) })).statusCode).toBe(400);
    expect((await drop(ann, { link: 'javascript:alert(1)' })).statusCode).toBe(400);
    expect((await drop(ann, { link: 'http://example.com/song' })).statusCode).toBe(400);
    // Named and declared as a photo, but the bytes are HTML.
    const fake = await drop(ann, { body: 'hi' }, { name: 'me.jpg', type: 'image/jpeg', data: Buffer.from('<html><script>alert(1)</script></html>') });
    expect(fake.statusCode).toBe(415);
    expect(readdirSync(join(dataDir, 'valentines'))).toEqual([]);
    const big = await drop(ann, {}, { name: 'big.jpg', type: 'image/jpeg', data: Buffer.concat([JPEG.subarray(0, 16), Buffer.alloc(10 * 1024 * 1024 + 1)]) });
    expect(big.statusCode).toBe(413);
    expect(readdirSync(join(dataDir, 'valentines'))).toEqual([]);
  });

  it('keeps a photo without its EXIF, typed by its bytes', async () => {
    const r = await drop(ann, { body: 'Photo', to: 'Olena' }, { name: 'IMG_0001.txt', type: 'text/plain', data: JPEG });
    expect(r.statusCode).toBe(200);
    const id = r.json().id as string;
    const saved = readFileSync(join(dataDir, 'valentines', `${id}.jpg`)).toString('latin1');
    expect(saved).not.toContain('GPS46');
    expect(saved).toContain('PIXELS');
    const media = await app.inject({ url: `/api/admin/valentines/${id}/media`, headers: { ...as(null, true), range: 'bytes=0-1' } });
    expect(media.statusCode).toBe(206);
    expect(media.headers['content-type']).toBe('image/jpeg');
    expect((await app.inject({ url: `/api/admin/valentines/${id}/media`, headers: as(ann) })).statusCode).toBe(401);
  });

  it('shows nothing on the projector before approval, and an anonymous author nowhere public', async () => {
    const a = (await drop(ann, { body: 'From a secret admirer', to: 'Bob Open', anonymous: '1' })).json().id as string;
    const s = (await drop(bob, { body: 'Signed with love', anonymous: '0', link: 'https://music.example/song' })).json().id as string;

    const show = () => app.inject({ url: '/api/admin/valentines/show', headers: as(null, true) });
    expect((await app.inject({ url: '/api/admin/valentines/show', headers: as(bob) })).statusCode).toBe(401);
    expect((await show()).json().valentines).toEqual([]);

    for (const id of [a, s]) {
      expect((await app.inject({ method: 'PUT', url: `/api/admin/valentines/${id}/status`, payload: { status: 'approved' }, headers: as(bob) })).statusCode).toBe(401);
      expect((await app.inject({ method: 'PUT', url: `/api/admin/valentines/${id}/status`, payload: { status: 'approved' }, headers: as(null, true) })).statusCode).toBe(200);
    }
    const shown = (await show()).json().valentines as { id: string; from: { name: string } | null }[];
    expect(shown.map((v) => v.id).sort()).toEqual([a, s].sort());
    expect(shown.find((v) => v.id === a)!.from).toBeNull();
    expect(shown.find((v) => v.id === s)!.from!.name).toBe('Bob Open');

    // Nothing a player or the projector reads carries the anonymous name.
    for (const r of [await show(), await app.inject({ url: '/api/home' }), await app.inject({ url: '/api/valentines', headers: as(bob) }), await app.inject({ url: '/api/valentines' })])
      expect(r.body).not.toContain(SECRET);

    // The admin's queue does.
    const queue = (await app.inject({ url: '/api/admin/valentines', headers: as(null, true) })).json();
    expect(queue.valentines.find((v: { id: string }) => v.id === a).author.name).toBe(SECRET);

    // Hidden leaves the projector.
    await app.inject({ method: 'PUT', url: `/api/admin/valentines/${s}/status`, payload: { status: 'hidden' }, headers: as(null, true) });
    expect((await show()).json().valentines.map((v: { id: string }) => v.id)).toEqual([a]);
  });

  it('the home block counts while open', async () => {
    const home = (await app.inject({ url: '/api/home' })).json();
    expect(home.valentines.count).toBeGreaterThan(0);
  });

  it('withdraw: own only, while open; files go with it', async () => {
    const r = await drop(ann, {}, { name: 'a.jpg', type: 'image/jpeg', data: JPEG });
    const id = r.json().id as string;
    const file = join(dataDir, 'valentines', `${id}.jpg`);
    expect(existsSync(file)).toBe(true);
    expect((await app.inject({ method: 'DELETE', url: `/api/valentines/${id}`, headers: as(bob) })).statusCode).toBe(404);
    await openBox(false);
    expect((await app.inject({ method: 'DELETE', url: `/api/valentines/${id}`, headers: as(ann) })).statusCode).toBe(403);
    await openBox(true);
    expect((await app.inject({ method: 'DELETE', url: `/api/valentines/${id}`, headers: as(ann) })).statusCode).toBe(200);
    expect(existsSync(file)).toBe(false);
  });

  it('rate-limits a player per hour', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await drop(bob, { body: `n${i}` })).statusCode);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it('a deleted profile takes its valentines and files', async () => {
    const id = (await drop(ann, {}, { name: 'a.jpg', type: 'image/jpeg', data: JPEG })).json().id as string;
    expect((await app.inject({ method: 'DELETE', url: '/api/me', headers: as(ann) })).statusCode).toBe(200);
    expect(existsSync(join(dataDir, 'valentines', `${id}.jpg`))).toBe(false);
    const queue = (await app.inject({ url: '/api/admin/valentines', headers: as(null, true) })).json();
    expect(JSON.stringify(queue)).not.toContain(SECRET);
  });
});
