import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  answerFromPublic,
  isCorrect,
  normalizeAnswer,
  publicQuestion,
  questionProblem,
  score,
  shuffledOrder,
  MAX_POINTS,
  QUIZ_THEMES,
  UNSCORED,
  type Question,
  type QuizTheme,
} from '@hgmk/protocol';
import { HttpError, namer, notFound, parse, requireAdmin, uuidParam, type RouteDeps } from './context.js';
import { requirePlayer } from './players.js';
import { arena as m } from '../i18n/uk.js';
import { idsFor } from '../lib/item-ids.js';

/**
 * Arena outside a live game: quiz editor (admin), game archive, season
 * leaderboard and solo runs of published quizzes.
 */

/** Stored practice runs of one quiz per player an hour (/finish); more still get their score. */
export const PRACTICE_RUNS_PER_HOUR = 20;

const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const base = {
  text: z.string().max(400),
  image: z.string().max(500).nullable().optional(),
  time: z.number().int().min(5).max(300),
  speed: z.boolean(),
  explanation: z.string().max(2000).nullable().optional(),
};
const options = z.array(z.string().max(160)).min(2).max(6);

export const questionSchema: z.ZodType<Question> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('single'), ...base, options, correct: z.number().int().min(0) }),
  z.object({ type: z.literal('multi'), ...base, options, correct: z.array(z.number().int().min(0)).max(6) }),
  z.object({
    type: z.literal('number'),
    ...base,
    correct: z.number(),
    tolerance: z.number().min(0),
    range: z.number().positive(),
    unit: z.string().max(20).nullable().optional(),
  }),
  z.object({
    type: z.literal('map'),
    ...base,
    correct: latLng,
    radiusKm: z.number().min(0),
    maxKm: z.number().positive(),
    view: z.object({ center: latLng, zoom: z.number().int().min(2).max(18) }),
  }),
  z.object({ type: z.literal('order'), ...base, items: z.array(z.string().max(160)).min(2).max(8) }),
  z.object({ type: z.literal('poll'), ...base, options }),
  z.object({ type: z.literal('wordcloud'), ...base }),
]) as z.ZodType<Question>;

const quizBody = z.object({
  title: z.string().trim().min(1, m.titleRequired).max(160),
  description: z.string().max(2000).default(''),
  topic: z.string().trim().max(60).nullable().default(null),
  questions: z.array(questionSchema).max(60),
  published: z.boolean().default(false),
  practice: z.boolean().default(true),
  theme: z.enum(QUIZ_THEMES).nullable().default(null),
});

interface QuizRow {
  id: string;
  title: string;
  description: string;
  topic: string | null;
  questions: Question[];
  published: boolean;
  practice: boolean;
  theme: QuizTheme | null;
  updated_at: Date;
  games: number;
}

/** School year start (1 September) bounds the leaderboard "season". */
export function seasonStart(now = new Date()): Date {
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return new Date(Date.UTC(year, 8, 1));
}

export function arenaRoutes(app: FastifyInstance, deps: RouteDeps, openLobbies: () => { pin: string; title: string; players: number }[]) {
  const { pool } = deps;

  async function loadQuiz(id: string): Promise<QuizRow> {
    const { rows } = await pool.query<QuizRow>(
      `SELECT q.*, (SELECT count(*)::int FROM games g WHERE g.quiz_id = q.id AND g.status = 'finished') AS games
       FROM quizzes q WHERE q.id = $1`,
      [id],
    );
    if (!rows[0]) throw notFound(m.quizNotFound);
    return rows[0];
  }

  app.get('/api/admin/quizzes', async (request) => {
    await requireAdmin(deps, request);
    const { rows } = await pool.query<QuizRow & { count: number; play_runs: number }>(
      `SELECT q.id, q.title, q.topic, q.published, q.practice, q.updated_at, jsonb_array_length(q.questions) AS count,
              (SELECT count(*)::int FROM games g WHERE g.quiz_id = q.id AND g.status = 'finished') AS games,
              (SELECT count(*)::int FROM play_runs r WHERE r.quiz_id = q.id) AS play_runs
       FROM quizzes q ORDER BY q.updated_at DESC`,
    );
    return { quizzes: rows };
  });

  app.get('/api/admin/quizzes/:id', async (request) => {
    await requireAdmin(deps, request);
    const quiz = await loadQuiz(uuidParam((request.params as { id: string }).id));
    return { quiz, problems: quiz.questions.map(questionProblem) };
  });

  app.post('/api/admin/quizzes', async (request) => {
    const p = await requireAdmin(deps, request);
    const body = parse(quizBody, request.body);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO quizzes (title, description, topic, questions, published, practice, theme, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [body.title, body.description, body.topic, JSON.stringify(body.questions), body.published, body.practice, body.theme, p.userId],
    );
    return { id: rows[0]!.id };
  });

  app.put('/api/admin/quizzes/:id', async (request) => {
    await requireAdmin(deps, request);
    const id = uuidParam((request.params as { id: string }).id);
    const body = parse(quizBody, request.body);
    if (body.published) {
      const problem = body.questions.map(questionProblem).findIndex(Boolean);
      if (problem >= 0) throw new HttpError(400, 'invalid', m.questionProblem(problem + 1, questionProblem(body.questions[problem]!)!));
      if (body.questions.length === 0) throw new HttpError(400, 'invalid', m.publishEmpty);
    }
    const { rowCount } = await pool.query(
      `UPDATE quizzes SET title = $2, description = $3, topic = $4, questions = $5, published = $6, practice = $7, theme = $8, updated_at = now()
       WHERE id = $1`,
      [id, body.title, body.description, body.topic, JSON.stringify(body.questions), body.published, body.practice, body.theme],
    );
    if (!rowCount) throw notFound(m.quizNotFound);
    return { ok: true };
  });

  app.post('/api/admin/quizzes/:id/copy', async (request) => {
    const p = await requireAdmin(deps, request);
    const quiz = await loadQuiz(uuidParam((request.params as { id: string }).id));
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO quizzes (title, description, topic, questions, published, practice, theme, created_by)
       VALUES ($1, $2, $3, $4, false, $5, $6, $7) RETURNING id`,
      [m.copyTitle(quiz.title), quiz.description, quiz.topic, JSON.stringify(quiz.questions), quiz.practice, quiz.theme, p.userId],
    );
    return { id: rows[0]!.id };
  });

  app.delete('/api/admin/quizzes/:id', async (request) => {
    await requireAdmin(deps, request);
    // Played games stay in the archive: they keep their own question snapshot.
    await pool.query('DELETE FROM quizzes WHERE id = $1', [uuidParam((request.params as { id: string }).id)]);
    return { ok: true };
  });

  app.get('/api/arena/live', async () => ({ lobbies: openLobbies() }));

  app.get('/api/arena/games', async (request) => {
    const show = await namer(deps, request);
    const { rows } = await pool.query<{ winner: string | null }>(
      `SELECT g.id, g.title, g.mode, g.finished_at, jsonb_array_length(g.questions) AS questions,
              (SELECT count(*)::int FROM game_players p WHERE p.game_id = g.id) AS players,
              (SELECT p.name FROM game_players p WHERE p.game_id = g.id AND p.rank = 1 LIMIT 1) AS winner
       FROM games g WHERE g.status = 'finished' AND g.started_at IS NOT NULL
       ORDER BY g.finished_at DESC LIMIT 200`,
    );
    return { games: rows.map((g) => ({ ...g, winner: g.winner && show(g.winner) })) };
  });

  app.get('/api/arena/games/:id', async (request) => {
    const viewer = await deps.player(request);
    const id = uuidParam((request.params as { id: string }).id);
    const { rows } = await pool.query<{
      id: string;
      title: string;
      mode: string;
      teams: string[];
      questions: Question[];
      reveals: unknown[];
      finished_at: Date;
      quiz_id: string | null;
    }>(`SELECT id, title, mode, teams, questions, reveals, finished_at, quiz_id FROM games WHERE id = $1 AND status = 'finished'`, [id]);
    const game = rows[0];
    if (!game) throw notFound(m.gameNotFound);
    const players = await pool.query<{ id: string; name: string; color: string; avatar: string; team: string | null; points: number; rank: number | null; mine: boolean }>(
      `SELECT id, name, color, avatar, team, points, rank, coalesce(player_id = $2, false) AS mine
       FROM game_players WHERE game_id = $1 ORDER BY rank NULLS LAST, points DESC`,
      [id, viewer?.id ?? null],
    );
    const show = await namer(deps, request);
    for (const p of players.rows) p.name = show(p.name);
    const me = players.rows.find((p) => p.mine);
    const mine = me
      ? (
          await pool.query<{ q_index: number; answer: unknown; accuracy: number | null; points: number }>(
            'SELECT q_index, answer, accuracy, points FROM game_answers WHERE player_id = $1',
            [me.id],
          )
        ).rows
      : [];
    const practiceOpen = game.quiz_id
      ? (await pool.query('SELECT 1 FROM quizzes WHERE id = $1 AND published AND practice', [game.quiz_id])).rowCount === 1
      : false;
    return {
      game: { ...game, practiceQuizId: practiceOpen ? game.quiz_id : null },
      players: players.rows.map(({ id: _id, ...rest }) => rest),
      myAnswers: mine,
    };
  });

  /** Season: sum of live-game points since 1 September. Name and avatar are current, from the profile. */
  app.get('/api/arena/rating', async (request) => {
    const viewer = await deps.player(request);
    const show = await namer(deps, request);
    const people = await pool.query<{ player_id: string; name: string; color: string; avatar: string; points: number; games: number }>(
      `SELECT gp.player_id, pl.name, pl.color, pl.avatar, sum(gp.points)::int AS points, count(*)::int AS games
       FROM game_players gp JOIN games g ON g.id = gp.game_id JOIN players pl ON pl.id = gp.player_id
       WHERE g.status = 'finished' AND g.finished_at >= $1
       GROUP BY gp.player_id, pl.name, pl.color, pl.avatar
       ORDER BY points DESC LIMIT 100`,
      [seasonStart()],
    );
    return {
      since: seasonStart(),
      people: people.rows.map(({ player_id, ...r }) => ({ ...r, name: show(r.name), me: player_id === viewer?.id })),
    };
  });

  app.get('/api/arena/practice', async (request) => {
    const viewer = await deps.player(request);
    const { rows } = await pool.query(
      `SELECT q.id, q.title, q.description, q.topic, q.theme, jsonb_array_length(q.questions) AS questions,
              (SELECT max(r.points) FROM practice_runs r WHERE r.quiz_id = q.id AND r.player_id = $1) AS best,
              (SELECT count(*)::int FROM practice_runs r WHERE r.quiz_id = q.id) AS runs
       FROM quizzes q WHERE q.published AND q.practice ORDER BY q.updated_at DESC`,
      [viewer?.id ?? null],
    );
    return { quizzes: rows };
  });

  async function practiceQuiz(id: string): Promise<QuizRow> {
    const quiz = await loadQuiz(id);
    if (!quiz.published || !quiz.practice) throw notFound(m.notPractice);
    return quiz;
  }

  /** Questions without answers; checked one at a time on the server. */
  app.get('/api/arena/practice/:id', async (request) => {
    const quiz = await practiceQuiz(uuidParam((request.params as { id: string }).id));
    return {
      quiz: { id: quiz.id, title: quiz.title, description: quiz.description, topic: quiz.topic, theme: quiz.theme },
      questions: quiz.questions.map((q, i) => publicQuestion(q, (n) => shuffledOrder(n), idsFor(`practice:${quiz.id}:${i}`))),
    };
  });

  app.post('/api/arena/practice/:id/check', async (request) => {
    const quiz = await practiceQuiz(uuidParam((request.params as { id: string }).id));
    const body = parse(z.object({ index: z.number().int().min(0), answer: z.unknown() }), request.body);
    const q = quiz.questions[body.index];
    if (!q) throw notFound(m.questionNotFound);
    const answer = normalizeAnswer(q, answerFromPublic(q, body.answer, idsFor(`practice:${quiz.id}:${body.index}`)));
    if (!answer) throw new HttpError(400, 'invalid', m.unrecognized);
    const s = score({ ...q, speed: false }, answer, 0);
    return { accuracy: s.accuracy, points: s.points, correct: isCorrect(s.accuracy), question: q };
  });

  app.post('/api/arena/practice/:id/finish', async (request) => {
    const viewer = await requirePlayer(deps, request);
    const quiz = await practiceQuiz(uuidParam((request.params as { id: string }).id));
    const body = parse(z.object({ answers: z.array(z.unknown()).max(60) }), request.body);
    let points = 0;
    let max = 0;
    quiz.questions.forEach((q, i) => {
      if (UNSCORED.has(q.type)) return;
      max += MAX_POINTS;
      const a = normalizeAnswer(q, answerFromPublic(q, body.answers[i], idsFor(`practice:${quiz.id}:${i}`)));
      if (a) points += score({ ...q, speed: false }, a, 0).points;
    });
    // History keeps at most PRACTICE_RUNS_PER_HOUR runs of one quiz per player an hour; past that the score is still
    // answered but not stored, so a script cannot grow the table (an honest run takes minutes).
    await pool.query(
      `INSERT INTO practice_runs (quiz_id, player_id, points, max_points)
       SELECT $1, $2, $3, $4
       WHERE (SELECT count(*) FROM practice_runs WHERE quiz_id = $1 AND player_id = $2 AND created_at > now() - interval '1 hour') < $5`,
      [quiz.id, viewer.id, points, max, PRACTICE_RUNS_PER_HOUR],
    );
    return { points, max };
  });
}
