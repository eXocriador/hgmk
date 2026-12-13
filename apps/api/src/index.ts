import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Sentry from '@sentry/node';
import pg from 'pg';
import fastifyMultipart from '@fastify/multipart';
import type { FastifyRequest } from 'fastify';
import { createAccountData } from './account-data.js';
import type { Arena } from './arena/socket.js';
import { startArena } from './arena/wire.js';
import { createAuth } from './auth/index.js';
import { seedDemo } from './demo/seed.js';
import { readEnv, type Env } from './env.js';
import { calendarName } from './i18n/uk.js';
import { createLogger } from './lib/log.js';
import { DATA_COLLECTION, scrubEvent } from './lib/sentry.js';
import { arenaRoutes } from './routes/arena.js';
import { SESSION_COOKIE, type RouteDeps } from './routes/context.js';
import { homeRoutes } from './routes/home.js';
import { configureLeague, leagueRoutes, startObservationLoop } from './routes/league.js';
import { playerOf, playerRoutes } from './routes/players.js';
import { playRoutes } from './routes/play.js';
import { portalRoutes, FILE_MAX } from './routes/portal.js';
import { tileRoutes } from './routes/tiles.js';
import { valentineRoutes } from './routes/valentines.js';
import { buildServer, type Check } from './server.js';
import { readSite, type Site } from './site.js';

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

function loadEnv(): Env {
  try {
    return readEnv();
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

const env = loadEnv();
if (!env.webDist) env.webDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');

// SITE_FILE is read and checked before anything starts, so a bad file stops the boot with its name.
let site: Site;
try {
  site = readSite(env.siteFile, env.contactEmail);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
configureLeague(site.league);

const { logger, logInfo, logWarn, logError } = createLogger({ service: 'hgmk-api', level: env.logLevel });
if (env.sentryDsn) {
  Sentry.init({ dsn: env.sentryDsn, release: env.version, environment: env.production ? 'production' : 'development', dataCollection: DATA_COLLECTION, beforeSend: scrubEvent });
}
const captureException = (error: unknown, context: Record<string, unknown>) => {
  logWarn(String(context.event ?? 'error'), { ...context, err: error instanceof Error ? error.message : String(error) });
  if (env.sentryDsn) Sentry.captureException(error, { extra: context });
};

if (!env.databaseUrl) fail('DATABASE_URL is not set: the portal keeps everything in Postgres.');

const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 5 });
const checks: Record<string, Check> = { postgres: async () => (await pool.query('SELECT 1')).rowCount === 1 };

const auth = createAuth({
  config: env.auth,
  pool,
  baseUrl: env.siteUrl,
  secret: env.sessionSecret,
  secureCookie: env.secureCookie,
  sessionDays: env.sessionDays,
  // The cookie name sessions were issued under; another name signs everyone out.
  cookieName: SESSION_COOKIE,
  // The provider's signed erase and export requests (OIDC_ACCOUNT_EVENTS).
  accountData: createAccountData(pool),
  log: logWarn,
});
Object.assign(checks, auth.checks);
const deps: RouteDeps = {
  pool,
  principal: (request: FastifyRequest) => auth.getPrincipal(request.headers),
  player: (request: FastifyRequest) => playerOf({ pool }, request),
  dataDir: env.dataDir,
  log: { warn: logWarn, error: logError },
};

// Circular dependency: routes read open lobbies from Arena, while Arena attaches to Fastify's HTTP server.
let arena: Arena | null = null;
const lobbies = () => arena?.openLobbies() ?? [];

const app = buildServer({
  env,
  site,
  checks,
  // A provider that is down only degrades: sessions confirmed in the last 12 h keep working.
  required: Object.keys(checks).filter((name) => name !== 'provider'),
  onServerError: captureException,
  auth,
  routes: (server) => {
    void server.register(fastifyMultipart, { limits: { fileSize: FILE_MAX, files: 1, fields: 5 } });
    playerRoutes(server, deps, lobbies);
    playRoutes(server, deps);
    arenaRoutes(server, deps, lobbies);
    portalRoutes(server, deps, { host: new URL(env.siteUrl).host, calendarName: calendarName(site.shortName) });
    leagueRoutes(server, deps);
    tileRoutes(server, { dataDir: env.dataDir, version: env.version, siteUrl: env.siteUrl, contactEmail: site.contactEmail, cacheMaxBytes: env.tileCacheMaxBytes, log: deps.log });
    homeRoutes(server, deps, lobbies);
    valentineRoutes(server, deps);
  },
});

arena = startArena(app.server, {
  pool,
  siteUrl: env.siteUrl,
  // The host socket reads the same principal as every admin route: role admin (auth/index.ts roleOf).
  principal: (cookie) => auth.getPrincipal({ cookie }),
  log: { warn: logWarn, error: logError },
});
const stopObservations = startObservationLoop(deps);

await pool.query(`UPDATE games SET status = 'aborted', finished_at = now() WHERE status = 'live'`).catch((error: unknown) =>
  logWarn('abort_stale_games_failed', { err: String(error) }),
);

if (env.demoContent) {
  await seedDemo(pool)
    .then((seeded) => logInfo('demo_content', { seeded }))
    .catch((error: unknown) => logWarn('demo_content_failed', { err: error instanceof Error ? error.message : String(error) }));
}

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    stopObservations();
    void (arena?.close() ?? Promise.resolve())
      .then(() => app.close())
      .then(() => pool.end())
      .finally(() => process.exit(0));
  });
}

try {
  await app.listen({ port: env.port, host: env.host });
  logger.info({ version: env.version, auth: env.auth.mode, checks: Object.keys(checks), sentry: !!env.sentryDsn }, 'hgmk api');
} catch (error) {
  logError('listen_failed', error);
  process.exit(1);
}
