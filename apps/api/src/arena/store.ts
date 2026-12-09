import type { AnswerPayload, GameMode, Question, RevealStats, Scored } from '@hgmk/protocol';
import type { Pool } from 'pg';

export interface GameStore {
  createGame(g: {
    id: string;
    quizId: string;
    title: string;
    mode: GameMode;
    teams: string[];
    pin: string;
    questions: Question[];
    hostId: string;
  }): Promise<void>;
  addPlayer(gameId: string, p: { playerId: string; name: string; color: string; avatar: string; team: string | null }): Promise<string>;
  saveAnswer(gameId: string, playerId: string, index: number, answer: AnswerPayload, scored: Scored, elapsedMs: number): Promise<void>;
  saveReveal(gameId: string, index: number, stats: RevealStats): Promise<void>;
  markStarted(gameId: string): Promise<void>;
  finish(gameId: string, status: 'finished' | 'aborted', standings: { playerId: string; points: number; rank: number }[]): Promise<void>;
}

export function pgGameStore(pool: Pool): GameStore {
  return {
    async createGame(g) {
      await pool.query(
        `INSERT INTO games (id, quiz_id, title, mode, teams, pin, questions, host_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [g.id, g.quizId, g.title, g.mode, g.teams, g.pin, JSON.stringify(g.questions), g.hostId],
      );
    },
    async addPlayer(gameId, p) {
      // Snapshot player name/avatar at game time so history reflects how they played that day.
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO game_players (game_id, player_id, name, color, avatar, team)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (game_id, player_id) DO UPDATE SET name = EXCLUDED.name, team = EXCLUDED.team
         RETURNING id`,
        [gameId, p.playerId, p.name, p.color, p.avatar, p.team],
      );
      return rows[0]!.id;
    },
    async saveAnswer(gameId, playerId, index, answer, scored, elapsedMs) {
      await pool.query(
        `INSERT INTO game_answers (game_id, player_id, q_index, answer, accuracy, points, elapsed_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [gameId, playerId, index, JSON.stringify(answer), scored.accuracy, scored.points, elapsedMs],
      );
    },
    async saveReveal(gameId, index, stats) {
      await pool.query(`UPDATE games SET reveals = jsonb_set(reveals, $2, $3, true) WHERE id = $1`, [
        gameId,
        [String(index)],
        JSON.stringify(stats),
      ]);
    },
    async markStarted(gameId) {
      await pool.query(`UPDATE games SET started_at = now() WHERE id = $1 AND started_at IS NULL`, [gameId]);
    },
    async finish(gameId, status, standings) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const s of standings) {
          await client.query(`UPDATE game_players SET points = $2, rank = $3 WHERE id = $1`, [s.playerId, s.points, s.rank]);
        }
        await client.query(`UPDATE games SET status = $2, finished_at = now() WHERE id = $1`, [gameId, status]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
