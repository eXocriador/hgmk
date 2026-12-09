import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import fastifyMultipart from '@fastify/multipart';
import { ARENA_NAMESPACE } from '@hgmk/protocol';
import type { RouteOptions } from 'fastify';
import { io as connect, type Socket } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import { startArena } from './arena/wire.js';
import type { Principal } from './auth/index.js';
import { roleOf } from './auth/index.js';
import { readEnv } from './env.js';
import { arenaRoutes } from './routes/arena.js';
import { arena as arenaText, errors } from './i18n/uk.js';
import { arenaHost, foreignWrite, type RouteDeps } from './routes/context.js';
import { homeRoutes } from './routes/home.js';
import { leagueRoutes } from './routes/league.js';
import { playRoutes } from './routes/play.js';
import { playerRoutes } from './routes/players.js';
import { portalRoutes, FILE_MAX } from './routes/portal.js';
import { tileRoutes } from './routes/tiles.js';
import { valentineRoutes } from './routes/valentines.js';
import { buildServer } from './server.js';

/**
 * The route table: every registered /api/admin/* route answers 401 without a session and 403 to a signed-in
 * non-admin, before it touches the database (the pool here throws). Every other /api/* route must be on the public
 * list below, so a new route is a decision, not an accident.
 */

const PUBLIC = new Set([
  'GET /api/account/me',
  'GET /api/site',
  'GET /api/site/privacy',
  'GET /api/play',
  'POST /api/play/question',
  'POST /api/play/answer',
  'GET /api/play/top',
  'GET /api/play/top/:quizId',
  'GET /api/arena/events',
  'GET /api/arena/events/:id',
  'GET /api/arena/live',
  'GET /api/arena/games',
  'GET /api/arena/games/:id',
  'GET /api/arena/rating',
  'GET /api/arena/practice',
  'GET /api/arena/practice/:id',
  'POST /api/arena/practice/:id/check',
  'POST /api/arena/practice/:id/finish',
  'GET /api/home',
  'GET /api/league',
  'PUT /api/league/forecast',
  'GET /api/valentines',
  'POST /api/valentines',
  'DELETE /api/valentines/:id',
  'GET /api/me',
  'POST /api/players',
  'PUT /api/me',
  'DELETE /api/me',
  'GET /api/me/stats',
  'GET /api/posts',
  'GET /api/events',
  'GET /api/events.ics',
  'GET /api/pages',
  'GET /api/pages/:slug',
  'GET /api/materials',
  'GET /api/files/:id',
]);

const env = readEnv({ NODE_ENV: 'test', APP_VERSION: 't', SESSION_SECRET: 'x'.repeat(32), ADMIN_TOKEN: 't'.repeat(32) });
const failing = () => Promise.reject(new Error('the database must not be reached'));
const pool = { query: failing, connect: failing } as unknown as RouteDeps['pool'];

const member: Principal = { sessionId: 's', userId: 'u-member', sub: 'm', email: 'm@example.com', name: null, level: 'member', role: roleOf('member') };
const admin: Principal = { sessionId: 's', userId: 'u-admin', sub: 'a', email: 'a@example.com', name: null, level: 'admin', role: roleOf('admin') };

function app(who: Principal | null) {
  const deps: RouteDeps = {
    pool,
    principal: async () => who,
    player: async () => null,
    dataDir: '/nonexistent',
    log: { warn() {}, error() {} },
  };
  const routes: RouteOptions[] = [];
  const server = buildServer({
    env,
    checks: {},
    auth: null,
    logger: false,
    routes: (s) => {
      s.addHook('onRoute', (route) => void routes.push(route));
      void s.register(fastifyMultipart, { limits: { fileSize: FILE_MAX, files: 1, fields: 5 } });
      playerRoutes(s, deps, () => []);
      playRoutes(s, deps);
      arenaRoutes(s, deps, () => []);
      portalRoutes(s, deps, { host: 'portal.example.com', calendarName: 'Events' });
      leagueRoutes(s, deps);
      tileRoutes(s, { dataDir: '/nonexistent', version: 't', siteUrl: 'http://localhost:3000', contactEmail: null, log: deps.log });
      homeRoutes(s, deps, () => []);
      valentineRoutes(s, deps);
    },
  });
  return { server, routes };
}

const UUID = '00000000-0000-4000-8000-000000000000';
const concrete = (url: string) => url.replace(/:id|:quizId/g, UUID).replace(/:slug/g, 'about');

describe('route table', () => {
  it('lists the admin routes and the public ones, and nothing else under /api', async () => {
    const { server, routes } = app(null);
    await server.ready();
    const api = [...new Set(routes.filter((r) => r.url.startsWith('/api/') && r.method !== 'HEAD').flatMap((r) => [r.method].flat().map((m) => `${m} ${r.url}`)))];
    const admin = api.filter((r) => r.split(' ')[1]!.startsWith('/api/admin/'));
    expect(admin.length).toBeGreaterThan(15);
    expect(api.filter((r) => !admin.includes(r) && !PUBLIC.has(r))).toEqual([]);
  });

  it('every /api/admin route: 401 without a session, 403 for a non-admin, before the database', async () => {
    const anon = app(null);
    const signed = app(member);
    await anon.server.ready();
    await signed.server.ready();
    const admin = anon.routes.filter((r) => r.url.startsWith('/api/admin/')).flatMap((r) => [r.method].flat().filter((m) => m !== 'HEAD').map((m) => ({ method: m, url: concrete(r.url) })));
    for (const { method, url } of admin) {
      const body = method === 'GET' || method === 'DELETE' ? {} : { headers: { 'content-type': 'application/json' }, payload: '{}' };
      const inject = (s: typeof anon.server) => s.inject({ method: method as 'GET', url, ...body });
      expect((await inject(anon.server)).statusCode, `${method} ${url} anon`).toBe(401);
      expect((await inject(signed.server)).statusCode, `${method} ${url} member`).toBe(403);
    }
  });

  it('the Arena host socket takes only an admin', async () => {
    const host = (who: Principal | null) => arenaHost(async () => who)('cookie');
    expect(await host(null)).toBeNull();
    expect(await host(member)).toBeNull();
    expect(await host(admin)).toEqual({ userId: 'u-admin' });
  });

  it('roleOf: owner and admin are admins, member is not', () => {
    expect(roleOf('owner')).toBe('admin');
    expect(roleOf('admin')).toBe('admin');
    expect(roleOf('member')).toBe('user');
  });
});

const SITE = env.siteUrl;
const SIBLING = 'http://evil.localhost:3000';
const ADMIN_COOKIE = 'hgmk_session_sid=admin-session';
const MEMBER_COOKIE = 'hgmk_session_sid=member-session';

/** One image upload with a text file: past the Origin rule it is a 400 (not an image), before the disk. */
const BOUNDARY = 'hgmk-test-boundary';
const upload = {
  'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
  payload: `--${BOUNDARY}\r\ncontent-disposition: form-data; name="file"; filename="a.txt"\r\ncontent-type: text/plain\r\n\r\nhello\r\n--${BOUNDARY}--\r\n`,
};

describe('writes from another origin', () => {
  it('a multipart POST with the admin cookie from another origin is refused; from the site it passes', async () => {
    const { server } = app(admin);
    await server.ready();
    const post = (headers: Record<string, string>) =>
      server.inject({ method: 'POST', url: '/api/admin/files?kind=image', headers: { 'content-type': upload['content-type'], ...headers }, payload: upload.payload });
    const sibling = await post({ cookie: ADMIN_COOKIE, origin: SIBLING });
    expect(sibling.statusCode).toBe(403);
    expect(sibling.json()).toMatchObject({ detail: { code: 'foreign-origin', message: errors.foreignOrigin } });
    expect((await post({ cookie: ADMIN_COOKIE })).statusCode, 'no Origin').toBe(403);
    expect((await post({ cookie: `__Host-${ADMIN_COOKIE.replace('_sid', '')}`, origin: SIBLING })).statusCode, 'secure cookie name').toBe(403);
    expect((await post({ cookie: ADMIN_COOKIE, origin: SITE })).statusCode, 'same origin').toBe(400);
    expect((await post({ cookie: 'other=1', origin: SIBLING })).statusCode, 'no session cookie').toBe(400);
  });

  it('reads and the provider back-channel are outside the rule', () => {
    const at = (method: string, url: string) => foreignWrite({ method, url, headers: { cookie: ADMIN_COOKIE, origin: SIBLING } }, SITE);
    expect(at('GET', '/api/admin/quizzes')).toBe(false);
    expect(at('HEAD', '/api/admin/quizzes')).toBe(false);
    for (const route of ['logout', 'erase', 'export']) expect(at('POST', `/api/account/oidc/${route}`), route).toBe(false);
    expect(at('POST', '/api/account/sign-out')).toBe(true);
    expect(at('DELETE', '/api/admin/quizzes/x?y=1')).toBe(true);
    expect(at('PUT', '/api/me')).toBe(true);
  });

  it('sees the session cookie wherever the sessions read it', () => {
    const write = (cookie: string) => foreignWrite({ method: 'POST', url: '/api/me', headers: { cookie, origin: SIBLING } }, SITE);
    const [name, value] = ADMIN_COOKIE.split('=') as [string, string];
    expect(write(`a=1;${name} =${value}`), 'space before =').toBe(true);
    expect(write(`a=1;   ${name}=${value}`)).toBe(true);
    expect(write(`x${name}=${value}`), 'another cookie').toBe(false);
  });

  it('a percent-encoded /api path is still under the rule', () => {
    const at = (url: string) => foreignWrite({ method: 'POST', url, headers: { cookie: ADMIN_COOKIE, origin: SIBLING } }, SITE);
    expect(at('/%61pi/admin/files')).toBe(true);
    expect(at('/%2561pi/admin/files'), 'double escape is not decoded by the router either').toBe(false);
    expect(at('/api%2Fadmin/files')).toBe(true);
    expect(at('/%zz/api/x'), 'bad escape').toBe(false);
  });
});

describe('the Arena socket', () => {
  async function arenaServer() {
    const http = createServer();
    const who: Record<string, Principal> = { [ADMIN_COOKIE]: admin, [MEMBER_COOKIE]: member };
    const errors: string[] = [];
    const arena = startArena(http, { pool, siteUrl: SITE, principal: async (cookie) => who[cookie] ?? null, log: { warn() {}, error: (event) => void errors.push(event) } });
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}${ARENA_NAMESPACE}`;
    const sockets: Socket[] = [];
    const open = (headers: Record<string, string>) =>
      new Promise<{ socket: Socket; connected: boolean }>((resolve) => {
        const socket = connect(url, { path: '/api/socket', transports: ['websocket'], extraHeaders: headers, reconnection: false, forceNew: true });
        sockets.push(socket);
        socket.on('connect', () => resolve({ socket, connected: true }));
        socket.on('connect_error', () => resolve({ socket, connected: false }));
      });
    const close = async () => {
      for (const s of sockets) s.close();
      await arena.close();
    };
    return { open, close, errors };
  }

  it('refuses a handshake with the admin cookie from another origin; players without a cookie connect', async () => {
    const s = await arenaServer();
    try {
      expect((await s.open({ cookie: ADMIN_COOKIE, origin: SIBLING })).connected, 'sibling with cookie').toBe(false);
      expect((await s.open({ cookie: ADMIN_COOKIE })).connected, 'cookie without Origin').toBe(false);
      expect((await s.open({ cookie: ADMIN_COOKIE, origin: SITE })).connected, 'site with cookie').toBe(true);
      expect((await s.open({ origin: SITE })).connected, 'player').toBe(true);
    } finally {
      await s.close();
    }
  });

  it('the host namespace takes only an admin: a signed-in non-admin cannot create a game', async () => {
    const s = await arenaServer();
    try {
      const create = async (cookie: string) => {
        const { socket, connected } = await s.open({ cookie, origin: SITE });
        expect(connected).toBe(true);
        return socket.timeout(5000).emitWithAck('host:create', { quizId: 'missing', mode: 'solo', teams: [] });
      };
      expect(await create(MEMBER_COOKIE)).toEqual({ ok: false, error: arenaText.hostAdminOnly });
      // The admin passes the host check and reaches the quiz lookup.
      expect(await create(ADMIN_COOKIE)).toEqual({ ok: false, error: arenaText.quizNotFound });
    } finally {
      await s.close();
    }
  });

  it('drops an event that needs an ack when it comes without one, and keeps serving the socket', async () => {
    const s = await arenaServer();
    try {
      const { socket } = await s.open({ origin: SITE });
      for (const event of ['player:check', 'player:join', 'player:answer', 'host:create', 'host:attach']) socket.emit(event, null);
      expect(await socket.timeout(5000).emitWithAck('player:check', '000000')).toEqual({ ok: false, error: arenaText.noPin });
      expect(s.errors).toEqual([]);
    } finally {
      await s.close();
    }
  });
});
