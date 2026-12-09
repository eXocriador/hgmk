import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { AppAuth } from './auth/index.js';
import type { Env } from './env.js';
import { errors } from './i18n/uk.js';
import { createHealth, type HealthCheck } from './lib/health.js';
import { foreignWrite, HttpError, sendError } from './routes/context.js';
import { defaultSite, publicSite, renderShell, type Site } from './site.js';

export type Check = HealthCheck;

export interface BuildServerOptions {
  env: Env;
  checks: Record<string, Check>;
  /** Checks outside this list report degraded, not dead. Default: every check. */
  required?: string[];
  auth: AppAuth | null;
  /** Branding (SITE_FILE). Default: the built-in neutral site. */
  site?: Site;
  routes?: (app: FastifyInstance) => void;
  onServerError?: (error: unknown, context: Record<string, unknown>) => void;
  logger?: boolean;
}

async function send(reply: FastifyReply, response: Response): Promise<FastifyReply> {
  for (const [name, value] of response.headers) reply.header(name, value);
  return reply.code(response.status).send(await response.json());
}

/** Top-level SPA route prefixes (apps/web/src/App.tsx); unknown paths still serve index.html but with HTTP 404. */
const CLIENT_ROUTES = new Set(['login', 'play', 'link', 'arena', 'league', 'news', 'events', 'info', 'materials', 'profile', 'privacy', 'admin', 'host', 'valentines']);

function isClientRoute(path: string): boolean {
  if (path === '/') return true;
  const first = path.split('/')[1] ?? '';
  return CLIENT_ROUTES.has(first);
}

function hasFileExtension(path: string): boolean {
  return /\.[A-Za-z0-9]{1,8}$/.test(path.slice(path.lastIndexOf('/') + 1));
}

/** Trust the `count` proxies nearest to the server: hop 0 is the socket peer. */
const hops = (count: number) => (_address: string, hop: number) => hop < count;

/**
 * Security headers on every answer, the SPA's and the API's: the page loads only its own scripts, styles and fonts,
 * images from itself and the site's `imgSources`, and is never framed. A reverse proxy may add stricter ones.
 */
export function securityHeaders(env: Env, site: Site): Record<string, string> {
  const formAction = env.auth.mode === 'oidc' ? `'self' ${new URL(env.auth.issuer).origin}` : "'self'";
  return {
    'content-security-policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      ["img-src 'self' data: blob:", ...site.imgSources].join(' '),
      "font-src 'self' data:",
      "connect-src 'self'",
      "media-src 'self' blob:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      `form-action ${formAction}`,
    ].join('; '),
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  };
}

export function buildServer(options: BuildServerOptions): FastifyInstance {
  const { env, checks, logger = true } = options;
  const site = options.site ?? defaultSite(env.contactEmail);
  const app = Fastify({
    // The request log never carries a query string: an OIDC callback's `code` and `state` live there.
    logger: logger
      ? {
          level: env.logLevel,
          serializers: {
            req: (request: { method: string; url: string; ip: string }) => ({ method: request.method, url: request.url.split('?')[0] ?? request.url, ip: request.ip }),
          },
        }
      : false,
    // How many proxies in front may set X-Forwarded-For (request.ip: the sign-in limit, the device list). 0: none.
    trustProxy: typeof env.trustProxy === 'number' ? hops(env.trustProxy) : env.trustProxy,
  });

  const headers = securityHeaders(env, site);
  app.addHook('onSend', async (_request, reply, payload) => {
    for (const [name, value] of Object.entries(headers)) if (!reply.hasHeader(name)) void reply.header(name, value);
    return payload;
  });

  // A write with the session cookie from another origin is refused before any route (routes/context.ts foreignWrite).
  const siteOrigin = new URL(env.siteUrl).origin;
  app.addHook('onRequest', async (request, reply) => {
    if (foreignWrite(request, siteOrigin)) return sendError(reply, new HttpError(403, 'foreign-origin', errors.foreignOrigin));
  });

  const health = createHealth({ version: env.version, checks, required: options.required ?? Object.keys(checks) });
  app.get('/health/live', async (_request, reply) => send(reply, health.live()));
  app.get('/health/ready', async (_request, reply) => send(reply, await health.ready()));

  const { auth } = options;
  // Sign-in routes under /api/account (auth/index.ts lists them).
  if (auth) void app.register(auth.fastifyPlugin);

  /**
   * Who is signed in, whether sign-in is suspended, and which sign-in form to draw:
   * `auth` is `{mode: 'token'}` or `{mode: 'oidc', label, start}`.
   */
  app.get('/api/account/me', async (request, reply) => {
    const { principal, signIn } = auth ? await auth.resolve(request.headers) : { principal: null, signIn: 'ok' as const };
    void reply.header('cache-control', 'no-store');
    return {
      user: principal
        ? { id: principal.userId, email: principal.email, name: principal.name, level: principal.level, role: principal.role, sessionId: principal.sessionId }
        : null,
      signIn,
      auth: auth?.info ?? { mode: 'token' },
    };
  });

  const publicPart = publicSite(site);
  app.get('/api/site', async () => publicPart);
  app.get('/api/site/privacy', async () => ({ markdown: site.privacy }));
  const ogImage = site.ogImage;
  if (ogImage) app.get('/brand/og.png', async (_request, reply) => reply.type('image/png').header('cache-control', 'public, max-age=3600').send(ogImage));

  const reportServerError = (error: unknown, request: FastifyRequest, status: number) =>
    options.onServerError?.(error, {
      event: 'http_5xx',
      status,
      method: request.method,
      // Log route pattern instead of raw URL to avoid leaking tokens or PII in query/path params.
      route: request.routeOptions.url ?? 'unmatched',
    });

  // A 5xx never carries the error's own text (a database or file message); the log keeps it.
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      if (error.status >= 500) reportServerError(error, request, error.status);
      return sendError(reply, error);
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      const message = status === 413 ? errors.tooLarge : error instanceof Error ? error.message : errors.badRequest;
      return sendError(reply, new HttpError(status, 'bad-request', message));
    }
    request.log.error(error);
    reportServerError(error, request, status ?? 500);
    return sendError(reply, new HttpError(500, 'internal', errors.internal));
  });

  options.routes?.(app);

  // The shell is read once and its %SITE_*% placeholders filled (site.ts); a deploy is a new process.
  const index = env.webDist ? join(env.webDist, 'index.html') : '';
  const shell = index && existsSync(index) ? renderShell(readFileSync(index, 'utf8'), site, env.siteUrl) : null;
  if (shell) {
    void app.register(fastifyStatic, {
      root: env.webDist,
      wildcard: false,
      index: false,
      // The raw index.html still has placeholders: it is served only as the filled shell below.
      allowedPath: (path) => path !== '/index.html',
      // Vite names every file under assets/ by its content hash, so a change is a new name; anything else revalidates.
      // Keep public/ out of an `assets/` folder: Vite would copy it there unhashed and it would stick for a year.
      setHeaders: (res, path) => {
        const hashed = relative(resolve(env.webDist), path).split(sep)[0] === 'assets';
        void res.header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  app.setNotFoundHandler(async (request, reply) => {
    const path = request.url.split('?')[0] ?? '/';
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const spa = isRead && shell && !path.startsWith('/api/') && !path.startsWith('/health');
    if (spa && (path === '/index.html' || !hasFileExtension(path))) {
      return reply
        .code(path === '/index.html' || isClientRoute(path) ? 200 : 404)
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-cache')
        .send(shell);
    }
    return reply.code(404).send({ detail: { code: 'not-found', params: {}, source: 'hgmk' } });
  });

  return app;
}
