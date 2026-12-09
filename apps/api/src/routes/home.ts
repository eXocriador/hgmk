import type { FastifyInstance } from 'fastify';
import type { QuizTheme } from '@hgmk/protocol';
import { namer, type RouteDeps } from './context.js';
import { seasonStart } from './arena.js';
import { currentWeather, localDate } from './league.js';
import { pastEvents } from './play.js';
import { boxState } from './valentines.js';

/**
 * Home in one request. No empty blocks: what has no content comes as an empty
 * array or `null` and the SPA skips it. Self-updating parts (weather, league,
 * leaderboard) carry the page while the admin has written nothing.
 */
export function homeRoutes(app: FastifyInstance, deps: RouteDeps, openLobbies: () => { pin: string; title: string; players: number }[]) {
  const { pool } = deps;
  app.get('/api/home', async (request) => {
    const viewer = await deps.player(request);
    const show = await namer(deps, request);
    const since = seasonStart();
    const [posts, events, recent, game, forecast, observed, top, practice, mine, playEvent, totals, past, week, podium, box] = await Promise.all([
      pool.query('SELECT id, title, body, pinned, published_at FROM posts ORDER BY pinned DESC, published_at DESC LIMIT 3'),
      pool.query(
        `SELECT id, title, description, place, starts_at, ends_at, organizer, quiz_id, dates FROM events
         WHERE coalesce(ends_at, starts_at + interval '2 hours') >= now() ORDER BY coalesce(ends_at, starts_at) LIMIT 4`,
      ),
      pool.query(
        `SELECT id, title, description, place, starts_at, ends_at, organizer, quiz_id, dates FROM events
         WHERE coalesce(ends_at, starts_at + interval '2 hours') < now() ORDER BY starts_at DESC LIMIT 4`,
      ),
      pool.query(
        `SELECT g.id, g.title, g.finished_at,
                (SELECT p.name FROM game_players p WHERE p.game_id = g.id AND p.rank = 1 LIMIT 1) AS winner,
                (SELECT count(*)::int FROM game_players p WHERE p.game_id = g.id) AS players
         FROM games g WHERE g.status = 'finished' AND g.started_at IS NOT NULL ORDER BY g.finished_at DESC LIMIT 1`,
      ),
      viewer ? pool.query('SELECT 1 FROM forecasts WHERE player_id = $1 AND day = $2', [viewer.id, localDate(new Date(), 1)]) : null,
      pool.query('SELECT day::text, t_max, t_min, precip_mm, wind_max FROM observations ORDER BY day DESC LIMIT 1'),
      pool.query<{ player_id: string; name: string; color: string; avatar: string; points: number }>(
        `SELECT gp.player_id, pl.name, pl.color, pl.avatar, sum(gp.points)::int AS points
         FROM game_players gp JOIN games g ON g.id = gp.game_id JOIN players pl ON pl.id = gp.player_id
         WHERE g.status = 'finished' AND g.finished_at >= $1
         GROUP BY gp.player_id, pl.name, pl.color, pl.avatar ORDER BY points DESC LIMIT 5`,
        [since],
      ),
      pool.query(
        `SELECT id, title, topic, theme, jsonb_array_length(questions) AS questions FROM quizzes
         WHERE published AND practice ORDER BY updated_at DESC LIMIT 3`,
      ),
      viewer
        ? pool.query<{ games: number; points: number; rank: number | null }>(
            `WITH season AS (
               SELECT gp.player_id, sum(gp.points)::int AS points, count(*)::int AS games
               FROM game_players gp JOIN games g ON g.id = gp.game_id
               WHERE g.status = 'finished' AND g.finished_at >= $2 AND gp.player_id IS NOT NULL
               GROUP BY gp.player_id
             ), ranked AS (SELECT *, rank() OVER (ORDER BY points DESC)::int AS rank FROM season)
             SELECT coalesce(r.games, 0) AS games, coalesce(r.points, 0) AS points, r.rank
             FROM (SELECT 1) one LEFT JOIN ranked r ON r.player_id = $1`,
            [viewer.id, since],
          )
        : null,
      pool.query<{ title: string; theme: QuizTheme | null; questions: number }>(
        `SELECT q.title, q.theme, jsonb_array_length(q.questions) AS questions
         FROM play_event e JOIN quizzes q ON q.id = e.quiz_id WHERE e.id = 1`,
      ),
      // Live portal counts: profiles, runs (solo events, live games, practice) and answers.
      pool.query<{ players: number; since: Date | null; runs: number; answers: number }>(
        `SELECT (SELECT count(*)::int FROM players) AS players,
                (SELECT min(created_at) FROM players) AS since,
                (SELECT count(*)::int FROM play_runs) + (SELECT count(*)::int FROM game_players) + (SELECT count(*)::int FROM practice_runs) AS runs,
                (SELECT count(*)::int FROM play_answers) + (SELECT count(*)::int FROM game_answers) AS answers`,
      ),
      pastEvents(pool),
      pool.query('SELECT day::text, t_max, t_min, precip_mm FROM observations ORDER BY day DESC LIMIT 7'),
      // Top three of every held event: the past-events card shows them.
      pool.query<{ quiz_id: string; name: string; color: string; avatar: string; points: number }>(
        `SELECT quiz_id, name, color, avatar, points FROM (
           SELECT r.quiz_id, p.name, p.color, p.avatar, r.points,
                  row_number() OVER (PARTITION BY r.quiz_id ORDER BY r.points DESC, r.finished_at NULLS LAST) AS n
           FROM play_runs r JOIN players p ON p.id = r.player_id) t
         WHERE n <= 3 ORDER BY quiz_id, n`,
      ),
      boxState(deps),
    ]);
    return {
      lobbies: openLobbies(),
      playEvent: playEvent.rows[0] ?? null,
      weather: currentWeather(),
      yesterday: observed.rows[0] ?? null,
      posts: posts.rows,
      events: events.rows,
      recent: recent.rows,
      lastGame: game.rows[0] ? { ...game.rows[0], winner: game.rows[0].winner && show(game.rows[0].winner) } : null,
      league: { target: localDate(new Date(), 1), done: (forecast?.rowCount ?? 0) > 0 },
      top: top.rows.map(({ player_id, ...r }) => ({ ...r, name: show(r.name), me: player_id === viewer?.id })),
      practice: practice.rows,
      me: mine?.rows[0] ?? null,
      totals: totals.rows[0]!,
      past: past.map(({ questions: _q, ...e }) => ({
        ...e,
        top: podium.rows.filter((r) => r.quiz_id === e.id).map(({ quiz_id: _id, ...r }) => ({ ...r, name: show(r.name) })),
      })),
      week: week.rows.reverse(),
      // Only while open: the situational slot shows the box, never a placeholder.
      valentines: box.open ? { closesAt: box.closesAt, count: box.count } : null,
    };
  });
}
