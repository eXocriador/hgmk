import type { Pool } from 'pg';
import type { Question } from '@hgmk/protocol';
import { demo } from '../i18n/uk.demo.js';

/**
 * Demo content for a fresh start (DEMO_CONTENT=true): one sample quiz with every question type, two announcements,
 * one event and one info page. The one rule: inserted only when the `demo_seeded` marker is absent AND `quizzes` is
 * empty, in one transaction under an advisory lock, so two processes starting at once seed once and a database with
 * content is never touched. Returns whether it inserted.
 */
export async function seedDemo(pool: Pool): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('hgmk:demo_seed'))`);
    const marked = await client.query(`SELECT 1 FROM markers WHERE name = 'demo_seeded'`);
    const content = await client.query('SELECT 1 FROM quizzes LIMIT 1');
    if (marked.rowCount || content.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    const quiz = await client.query<{ id: string }>(
      `INSERT INTO quizzes (title, description, topic, questions, published, practice) VALUES ($1, $2, $3, $4, true, true) RETURNING id`,
      [demo.quiz.title, demo.quiz.description, demo.quiz.topic, JSON.stringify(demo.quiz.questions satisfies Question[])],
    );
    for (const [i, post] of demo.posts.entries()) {
      await client.query(`INSERT INTO posts (title, body, pinned, published_at) VALUES ($1, $2, $3, now() - make_interval(hours => $4))`, [
        post.title,
        post.body,
        i === 0,
        i * 26,
      ]);
    }
    await client.query(
      `INSERT INTO events (title, description, place, organizer, quiz_id, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5, date_trunc('day', now()) + interval '7 days 12 hours', date_trunc('day', now()) + interval '7 days 13 hours 30 minutes')`,
      [demo.event.title, demo.event.description, demo.event.place, demo.event.organizer, quiz.rows[0]!.id],
    );
    await client.query(`INSERT INTO pages (slug, title, body, sort) VALUES ($1, $2, $3, 0) ON CONFLICT (slug) DO NOTHING`, [
      demo.page.slug,
      demo.page.title,
      demo.page.body,
    ]);
    await client.query(`INSERT INTO markers (name) VALUES ('demo_seeded')`);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
