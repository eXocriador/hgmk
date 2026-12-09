import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { answerFromPublic, isCorrect, normalizeAnswer, publicQuestion, score, shuffledOrder, UNSCORED, type Question, type QuizTheme } from '@hgmk/protocol';
import { HttpError, namer, notFound, parse, uuidParam, type RouteDeps } from './context.js';
import { requirePlayer } from './players.js';
import { idsFor } from '../lib/item-ids.js';
import { play as m } from '../i18n/uk.js';

/**
 * Solo quiz by QR (`/play` without PIN): one quiz from `play_event`, own pace,
 * one attempt per player. Timer and speed bonus are counted by the server from
 * `asked_at`, so a reload doesn't give time back and reopening shows the
 * final, not a new attempt.
 */

/** Network slack over question time; later answers score zero. */
const GRACE_MS = 2500;

interface Event {
  quiz_id: string;
  opens_at: Date;
  title: string;
  theme: QuizTheme | null;
  questions: Question[];
}

interface Run {
  current: number;
  asked_at: Date | null;
  points: number;
  correct: number;
  finished_at: Date | null;
}

/** Held solo quizzes (`play_runs`), newest first: the events archive. */
export async function pastEvents(pool: RouteDeps['pool'], id?: string) {
  const { rows } = await pool.query<{
    id: string;
    title: string;
    description: string;
    theme: QuizTheme | null;
    questions: number;
    held_at: Date;
    participants: number;
    finished: number;
    answers: number;
  }>(
    `SELECT q.id, q.title, q.description, q.theme, jsonb_array_length(q.questions) AS questions,
            r.held_at, r.participants, r.finished,
            (SELECT count(*)::int FROM play_answers a WHERE a.quiz_id = q.id) AS answers
     FROM quizzes q
     JOIN (SELECT quiz_id, min(started_at) AS held_at, count(*)::int AS participants, count(finished_at)::int AS finished
           FROM play_runs GROUP BY quiz_id) r ON r.quiz_id = q.id
     WHERE ($1::uuid IS NULL OR q.id = $1)
     ORDER BY r.held_at DESC`,
    [id ?? null],
  );
  return rows;
}

export function playRoutes(app: FastifyInstance, deps: RouteDeps) {
  const { pool } = deps;

  async function event(): Promise<Event | null> {
    const { rows } = await pool.query<Event>(
      `SELECT e.quiz_id, e.opens_at, q.title, q.theme, q.questions FROM play_event e JOIN quizzes q ON q.id = e.quiz_id WHERE e.id = 1`,
    );
    return rows[0] ?? null;
  }

  async function runOf(quizId: string, playerId: string): Promise<Run | null> {
    const { rows } = await pool.query<Run>(
      'SELECT current, asked_at, points, correct, finished_at FROM play_runs WHERE quiz_id = $1 AND player_id = $2',
      [quizId, playerId],
    );
    return rows[0] ?? null;
  }

  const scoredCount = (qs: Question[]) => qs.filter((q) => !UNSCORED.has(q.type)).length;

  /** Current state: quiz, whether open, and this player's position in it. */
  app.get('/api/play', async (request) => {
    const e = await event();
    if (!e) return { event: null };
    const player = await deps.player(request);
    const run = player ? await runOf(e.quiz_id, player.id) : null;
    return {
      event: { title: e.title, theme: e.theme, count: e.questions.length, scored: scoredCount(e.questions), opensAt: e.opens_at, open: e.opens_at.getTime() <= Date.now() },
      run: run && { current: run.current, points: run.points, correct: run.correct, finished: run.finished_at !== null },
      serverNow: Date.now(),
    };
  });

  async function openEvent(): Promise<Event> {
    const e = await event();
    if (!e) throw new HttpError(404, 'no-event', m.noEvent);
    if (e.opens_at.getTime() > Date.now()) throw new HttpError(409, 'not-open', m.notOpen);
    return e;
  }

  /**
   * Current question. The first request sets `asked_at`, the timer start.
   * Idempotent: a repeat (reload) returns the same deadline.
   */
  app.post('/api/play/question', async (request) => {
    const player = await requirePlayer(deps, request);
    const e = await openEvent();
    await pool.query('INSERT INTO play_runs (quiz_id, player_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [e.quiz_id, player.id]);
    const { rows } = await pool.query<Run>(
      `UPDATE play_runs SET asked_at = coalesce(asked_at, now())
       WHERE quiz_id = $1 AND player_id = $2 AND finished_at IS NULL
       RETURNING current, asked_at, points, correct, finished_at`,
      [e.quiz_id, player.id],
    );
    const run = rows[0];
    if (!run) return { done: true };
    const q = e.questions[run.current]!;
    return {
      done: false,
      index: run.current,
      total: e.questions.length,
      question: publicQuestion(q, (n) => shuffledOrder(n), idsFor(`play:${e.quiz_id}:${player.id}:${run.current}`)),
      deadline: run.asked_at!.getTime() + q.time * 1000,
      serverNow: Date.now(),
      points: run.points,
    };
  });

  /** Answer to the current question (`answer: null` = time ran out). */
  app.post('/api/play/answer', async (request) => {
    const player = await requirePlayer(deps, request);
    const e = await openEvent();
    const body = parse(z.object({ index: z.number().int().min(0), answer: z.unknown() }), request.body);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<Run>(
        `SELECT current, asked_at, points, correct, finished_at FROM play_runs
         WHERE quiz_id = $1 AND player_id = $2 FOR UPDATE`,
        [e.quiz_id, player.id],
      );
      const run = rows[0];
      if (!run || run.finished_at || run.current !== body.index || !run.asked_at) {
        await client.query('ROLLBACK');
        throw new HttpError(409, 'stale', m.stale);
      }
      const q = e.questions[run.current]!;
      const elapsed = Date.now() - run.asked_at.getTime();
      const late = elapsed > q.time * 1000 + GRACE_MS;
      const answer = late || body.answer == null ? null : normalizeAnswer(q, answerFromPublic(q, body.answer, idsFor(`play:${e.quiz_id}:${player.id}:${run.current}`)));
      const s = answer ? score(q, answer, Math.min(elapsed, q.time * 1000)) : { accuracy: null, points: 0 };
      const right = !UNSCORED.has(q.type) && isCorrect(s.accuracy);
      const last = run.current + 1 >= e.questions.length;
      await client.query(
        `INSERT INTO play_answers (quiz_id, player_id, q_index, answer, accuracy, points, elapsed_ms) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [e.quiz_id, player.id, run.current, answer ? JSON.stringify(answer) : null, s.accuracy, s.points, elapsed],
      );
      await client.query(
        `UPDATE play_runs SET current = current + 1, asked_at = NULL, points = points + $3, correct = correct + $4,
           finished_at = CASE WHEN $5 THEN now() END
         WHERE quiz_id = $1 AND player_id = $2`,
        [e.quiz_id, player.id, s.points, right ? 1 : 0, last],
      );
      await client.query('COMMIT');
      return {
        accuracy: s.accuracy,
        points: s.points,
        correct: right,
        late,
        question: q,
        total: run.points + s.points,
        finished: last,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });

  async function boardFor(quizId: string, title: string, theme: QuizTheme | null, questions: Question[], viewerId: string | undefined, show: (n: string) => string) {
    const { rows } = await pool.query<{ player_id: string; name: string; color: string; avatar: string; points: number; correct: number; current: number; finished: boolean }>(
      `SELECT r.player_id, p.name, p.color, p.avatar, r.points, r.correct, r.current, r.finished_at IS NOT NULL AS finished
       FROM play_runs r JOIN players p ON p.id = r.player_id
       WHERE r.quiz_id = $1 ORDER BY r.points DESC, r.finished_at NULLS LAST, r.started_at LIMIT 500`,
      [quizId],
    );
    const people = rows.map(({ player_id, ...r }, i) => ({ ...r, name: show(r.name), place: i + 1, me: player_id === viewerId }));
    return { event: { id: quizId, title, theme, count: questions.length, scored: scoredCount(questions) }, people, total: people.length };
  }

  /** Leaderboard of the current event (`/play/top`). */
  app.get('/api/play/top', async (request) => {
    const e = await event();
    if (!e) return { event: null, people: [], total: 0 };
    const player = await deps.player(request);
    return boardFor(e.quiz_id, e.title, e.theme, e.questions, player?.id, await namer(deps, request));
  });

  /** Events archive and the results of one event (`/arena/events/:id`). */
  app.get('/api/arena/events', async () => ({ events: await pastEvents(pool) }));

  app.get('/api/arena/events/:id', async (request) => {
    const id = uuidParam((request.params as { id: string }).id);
    const [event] = await pastEvents(pool, id);
    if (!event) throw notFound(m.eventNotFound);
    const { rows } = await pool.query<{ questions: Question[] }>('SELECT questions FROM quizzes WHERE id = $1', [id]);
    const player = await deps.player(request);
    const board = await boardFor(id, event.title, event.theme, rows[0]!.questions, player?.id, await namer(deps, request));
    return { event: { ...event, scored: board.event.scored }, people: board.people };
  });

  /** Leaderboard of one quiz by ID (`/play/top/:quizId`). */
  app.get('/api/play/top/:quizId', async (request) => {
    const quizId = uuidParam((request.params as { quizId: string }).quizId);
    const { rows } = await pool.query<{ title: string; theme: QuizTheme | null; questions: Question[] }>(
      'SELECT title, theme, questions FROM quizzes WHERE id = $1',
      [quizId],
    );
    const q = rows[0];
    if (!q) return { event: null, people: [], total: 0 };
    const player = await deps.player(request);
    return boardFor(quizId, q.title, q.theme, q.questions, player?.id, await namer(deps, request));
  });
}
