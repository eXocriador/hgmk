import { QUESTION_TYPES } from '@hgmk/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { questionSchema } from '../routes/arena.js';
import { freshDatabase, testDatabaseUrl } from '../testing/db.js';
import { seedDemo } from './seed.js';

describe.skipIf(!testDatabaseUrl)('demo content', () => {
  const dbs: Awaited<ReturnType<typeof freshDatabase>>[] = [];
  afterEach(async () => {
    for (const db of dbs.splice(0)) await db.drop();
  });
  const fresh = async () => {
    const db = await freshDatabase();
    dbs.push(db);
    return db.pool;
  };
  const count = async (pool: Awaited<ReturnType<typeof fresh>>, table: string) =>
    (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

  it('an empty database gets one quiz with every question type, two announcements, one event and one info page', async () => {
    const pool = await fresh();
    expect(await seedDemo(pool)).toBe(true);
    const quizzes = (await pool.query<{ questions: unknown[]; published: boolean }>('SELECT questions, published FROM quizzes')).rows;
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]!.published).toBe(true);
    const questions = quizzes[0]!.questions.map((q) => questionSchema.parse(q));
    expect(new Set(questions.map((q) => q.type))).toEqual(new Set(QUESTION_TYPES));
    expect(await count(pool, 'posts')).toBe(2);
    expect(await count(pool, 'events')).toBe(1);
    expect(await count(pool, 'pages')).toBe(1);
    expect((await pool.query(`SELECT 1 FROM events WHERE starts_at > now() AND quiz_id IS NOT NULL`)).rowCount).toBe(1);
    expect((await pool.query(`SELECT 1 FROM markers WHERE name = 'demo_seeded'`)).rowCount).toBe(1);
  });

  it('runs once: a second start and a start after the admin deleted it insert nothing', async () => {
    const pool = await fresh();
    expect(await seedDemo(pool)).toBe(true);
    expect(await seedDemo(pool)).toBe(false);
    expect(await count(pool, 'quizzes')).toBe(1);
    await pool.query('DELETE FROM events; DELETE FROM quizzes; DELETE FROM posts; DELETE FROM pages');
    expect(await seedDemo(pool)).toBe(false);
    expect(await count(pool, 'quizzes')).toBe(0);
    expect(await count(pool, 'posts')).toBe(0);
  });

  it('never touches a database with content, even without the marker', async () => {
    const pool = await fresh();
    await pool.query(`INSERT INTO quizzes (title) VALUES ('Real quiz')`);
    expect(await seedDemo(pool)).toBe(false);
    expect(await count(pool, 'quizzes')).toBe(1);
    expect(await count(pool, 'posts')).toBe(0);
    expect((await pool.query(`SELECT 1 FROM markers`)).rowCount).toBe(0);
  });

  it('two processes starting at once seed once', async () => {
    const pool = await fresh();
    const results = await Promise.all([seedDemo(pool), seedDemo(pool), seedDemo(pool)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await count(pool, 'quizzes')).toBe(1);
    expect(await count(pool, 'posts')).toBe(2);
  });
});
