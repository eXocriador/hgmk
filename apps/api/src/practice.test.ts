import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from './demo/seed.js';
import { readEnv } from './env.js';
import { arenaRoutes, PRACTICE_RUNS_PER_HOUR } from './routes/arena.js';
import type { RouteDeps } from './routes/context.js';
import { playerOf, playerRoutes } from './routes/players.js';
import { buildServer } from './server.js';
import { freshDatabase, testDatabaseUrl } from './testing/db.js';

/** Practice runs against a real Postgres: history keeps a bounded number of runs per player and quiz an hour. */

describe.skipIf(!testDatabaseUrl)('practice runs', () => {
  let db: Awaited<ReturnType<typeof freshDatabase>>;
  let app: FastifyInstance;
  let quizId: string;

  beforeAll(async () => {
    db = await freshDatabase();
    const pool = db.pool;
    await seedDemo(pool);
    const deps: RouteDeps = { pool, principal: async () => null, player: (request) => playerOf({ pool }, request), dataDir: '/nonexistent', log: { warn() {}, error() {} } };
    const env = readEnv({ NODE_ENV: 'test', APP_VERSION: 't', SESSION_SECRET: 'x'.repeat(32), ADMIN_TOKEN: 't'.repeat(32) });
    app = buildServer({ env, checks: {}, auth: null, logger: false, routes: (s) => (playerRoutes(s, deps, () => []), arenaRoutes(s, deps, () => [])) });
    await app.ready();
    const { rows } = await pool.query<{ id: string }>('SELECT id FROM quizzes WHERE practice LIMIT 1');
    quizId = rows[0]!.id;
  });
  afterAll(async () => {
    await app?.close();
    await db?.drop();
  });

  const newPlayer = async (name: string) =>
    (await app.inject({ method: 'POST', url: '/api/players', payload: { name, color: 'sky', avatar: 'fox' } })).json<{ token: string }>().token;
  const finish = (token: string) =>
    app.inject({ method: 'POST', url: `/api/arena/practice/${quizId}/finish`, headers: { 'x-hgmk-player': token }, payload: { answers: [] } });
  const stored = async () => (await db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM practice_runs')).rows[0]!.n;

  it('stores at most PRACTICE_RUNS_PER_HOUR runs of a quiz per player an hour, and still answers the score', async () => {
    const [olena, petro] = [await newPlayer('Olena'), await newPlayer('Petro')];
    for (let i = 0; i < PRACTICE_RUNS_PER_HOUR + 5; i++) {
      const res = await finish(olena);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ points: 0, max: expect.any(Number) });
    }
    expect(await stored()).toBe(PRACTICE_RUNS_PER_HOUR);
    // Another player is counted on their own.
    expect((await finish(petro)).statusCode).toBe(200);
    expect(await stored()).toBe(PRACTICE_RUNS_PER_HOUR + 1);
    // An hour later the history takes runs again.
    await db.pool.query(`UPDATE practice_runs SET created_at = created_at - interval '61 minutes'`);
    expect((await finish(olena)).statusCode).toBe(200);
    expect(await stored()).toBe(PRACTICE_RUNS_PER_HOUR + 2);
  });
});
