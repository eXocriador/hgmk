import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readEnv } from './env.js';
import { HttpError } from './routes/context.js';
import { buildServer, type BuildServerOptions } from './server.js';
import { defaultSite } from './site.js';

const env = readEnv({ ADMIN_TOKEN: 't'.repeat(32), APP_VERSION: 'abc1234', NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(32) });
const server = (checks: BuildServerOptions['checks']) =>
  buildServer({ env, checks, auth: null, logger: false });

describe('health', () => {
  it('/health/live: 200 and the image version, with no dependency', async () => {
    const response = await server({ postgres: async () => false }).inject({ method: 'GET', url: '/health/live' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ version: 'abc1234' });
  });

  it('/health/ready: 200 when every check is alive', async () => {
    const response = await server({ postgres: async () => true, redis: async () => true }).inject({
      method: 'GET',
      url: '/health/ready',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ version: 'abc1234' });
  });

  it('/health/ready: 503 when a required check fails or throws', async () => {
    const dead = await server({ postgres: async () => false }).inject({ method: 'GET', url: '/health/ready' });
    expect(dead.statusCode).toBe(503);
    const threw = await server({
      redis: async () => {
        throw new Error('ECONNREFUSED');
      },
    }).inject({ method: 'GET', url: '/health/ready' });
    expect(threw.statusCode).toBe(503);
  });
});

describe('/api/account/me', () => {
  it('no session: user null, sign-in not suspended', async () => {
    const app = buildServer({ env, checks: {}, auth: null, logger: false });
    const response = await app.inject({ method: 'GET', url: '/api/account/me' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ user: null, signIn: 'ok', auth: { mode: 'token' } });
  });
});

describe('SPA fallback', () => {
  const dist = mkdtempSync(join(tmpdir(), 'web-dist-'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>spa</title>');
  writeFileSync(join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /api/\n');
  writeFileSync(join(dist, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'assets/index-AbC123.js'), 'export {};');
  writeFileSync(join(dist, 'assets/index-AbC123.css'), 'body{}');
  const spaEnv = readEnv({ ADMIN_TOKEN: 't'.repeat(32), APP_VERSION: 'abc1234', NODE_ENV: 'test', SESSION_SECRET: 'x'.repeat(32), WEB_DIST: dist });
  const app = () =>
    buildServer({ env: spaEnv, checks: {}, auth: null, logger: false });
  const get = (url: string) => app().inject({ method: 'GET', url });

  it('client routes: 200 and index.html', async () => {
    for (const url of ['/', '/arena', '/arena/games/5', '/league', '/info/rules?x=1']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
    }
  });

  it('an unknown path: 404, but with a human page', async () => {
    const response = await get('/q-deadbeef');
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('<title>spa</title>');
  });

  it('a missing path with an extension: 404 without HTML', async () => {
    for (const url of ['/favicon.ico', '/missing.png']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(404);
      expect(response.headers['content-type']).not.toContain('text/html');
    }
  });

  it('robots.txt is served as a file from dist', async () => {
    const response = await get('/robots.txt');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
  });

  const directives = (value: unknown) =>
    String(value ?? '')
      .split(',')
      .map((d) => d.trim().toLowerCase());

  it('AC1 hashed assets under /assets/ are immutable for a year', async () => {
    for (const url of ['/assets/index-AbC123.js', '/assets/index-AbC123.css']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['cache-control'], url).toBe('public, max-age=31536000, immutable');
    }
  });

  it('AC1 the shell and every other static file revalidate (no-cache, never no-store)', async () => {
    const answers: [string, number][] = [
      ['/', 200],
      ['/index.html', 200],
      ['/robots.txt', 200],
      ['/icon.svg', 200],
      ['/q-zz91x', 404],
    ];
    for (const [url, status] of answers) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(status);
      const cache = directives(response.headers['cache-control']);
      expect(cache, url).toContain('no-cache');
      expect(cache, url).not.toContain('no-store');
      expect(cache, url).not.toContain('immutable');
    }
  });

  it('AC1 a missing hashed asset is a JSON 404 without immutable', async () => {
    const response = await get('/assets/old-1234.js');
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(String(response.headers['cache-control'] ?? '')).not.toContain('immutable');
  });

  it('an unknown /api/ path: JSON 404', async () => {
    const response = await get('/api/nope');
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
  });
});

describe('server errors reach onServerError', () => {
  it('5xx (an unexpected failure and HttpError 5xx) is reported without the URL; 4xx is not', async () => {
    const reported: { error: unknown; context: Record<string, unknown> }[] = [];
    const app = buildServer({
      env,
      checks: {},
      auth: null,
      logger: false,
      onServerError: (error, context) => reported.push({ error, context }),
      routes: (server) => {
        server.get('/api/boom/:id', async () => {
          throw new Error('db down');
        });
        server.get('/api/teapot', async () => {
          throw new HttpError(503, 'unavailable', 'Temporarily unavailable');
        });
        server.get('/api/missing', async () => {
          throw new HttpError(404, 'not-found', 'Missing');
        });
        server.get('/api/bad', async () => {
          throw Object.assign(new Error('bad'), { statusCode: 400 });
        });
      },
    });

    expect((await app.inject({ method: 'GET', url: '/api/boom/42?token=secret' })).statusCode).toBe(500);
    expect((await app.inject({ method: 'GET', url: '/api/teapot' })).statusCode).toBe(503);
    expect((await app.inject({ method: 'GET', url: '/api/missing' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/bad' })).statusCode).toBe(400);

    expect(reported.map((one) => one.context)).toEqual([
      { event: 'http_5xx', status: 500, method: 'GET', route: '/api/boom/:id' },
      { event: 'http_5xx', status: 503, method: 'GET', route: '/api/teapot' },
    ]);
  });
});

describe('security headers and generic 5xx', () => {
  const dist = mkdtempSync(join(tmpdir(), 'web-dist-'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>spa</title>');
  writeFileSync(join(dist, 'robots.txt'), 'User-agent: *\n');
  const app = (over: Partial<BuildServerOptions> = {}) =>
    buildServer({
      env: { ...env, webDist: dist },
      checks: {},
      auth: null,
      logger: false,
      routes: (server) => {
        server.get('/api/boom', async () => {
          throw new Error('relation "secret_table" does not exist');
        });
      },
      ...over,
    });

  it('every answer carries the CSP, frame, sniffing, referrer and permissions headers', async () => {
    for (const url of ['/', '/robots.txt', '/api/site', '/api/nope', '/health/live', '/api/boom', '/q-missing']) {
      const response = await app().inject({ method: 'GET', url });
      const csp = String(response.headers['content-security-policy']);
      expect(csp, url).toContain("script-src 'self'");
      expect(csp, url).toContain("frame-ancestors 'none'");
      expect(csp, url).toContain("object-src 'none'");
      expect(csp, url).toContain("form-action 'self'");
      expect(response.headers['x-content-type-options'], url).toBe('nosniff');
      expect(response.headers['x-frame-options'], url).toBe('DENY');
      expect(response.headers['referrer-policy'], url).toBe('strict-origin-when-cross-origin');
      expect(String(response.headers['permissions-policy']), url).toContain('camera=()');
    }
  });

  it('img-src lists the site imgSources; under OIDC form-action allows the issuer origin', async () => {
    const oidcEnv = readEnv({
      NODE_ENV: 'test',
      SESSION_SECRET: 'x'.repeat(32),
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: 'https://id.example.com/realm',
      OIDC_CLIENT_ID: 'c',
      OIDC_CLIENT_SECRET: 's',
      OIDC_LEVEL_CLAIM: 'level',
    });
    const response = await buildServer({
      env: oidcEnv,
      site: { ...defaultSite(), imgSources: ['https://images.example.com'] },
      checks: {},
      auth: null,
      logger: false,
    }).inject({ method: 'GET', url: '/api/site' });
    const csp = String(response.headers['content-security-policy']);
    expect(csp).toContain("img-src 'self' data: blob: https://images.example.com;");
    expect(csp).toContain("form-action 'self' https://id.example.com");
  });

  it('a 5xx body carries no error text', async () => {
    const response = await app().inject({ method: 'GET', url: '/api/boom' });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('secret_table');
    expect(response.json().detail.code).toBe('internal');
  });
});
