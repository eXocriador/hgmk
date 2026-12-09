import type { Pool } from 'pg';

/**
 * The identity provider's erase and export requests (OIDC_ACCOUNT_EVENTS; the sign-in module's `accountData`). An
 * account is the host and editor only: `users` plus its sessions. Players are anonymous (a browser key, never linked
 * to an account), so `DELETE /api/me` is theirs. Erase deletes the account row and its sessions. The rule: what the
 * person made goes unless other people took part in it, then it stays unlinked (ON DELETE SET NULL). A hosted game
 * nobody joined goes (a live one stays: the game runs from memory); a quiz goes unless it was played (a game of it,
 * a solo run, a practice run); news posts go (nobody's part in a post is recorded). Files and materials are portal
 * content and stay unlinked.
 */

/** Tables that point at `users`, and the column: every one must be SET NULL or CASCADE (the DB test checks). */
const AUTHORED = [
  ['quizzes', 'created_by', 'id, title, published, created_at'],
  ['posts', 'created_by', 'id, title, published_at'],
  ['files', 'created_by', 'id, name, mime, size, created_at'],
  ['materials', 'created_by', 'id, title, subject, created_at'],
  ['games', 'host_id', 'id, title, status, created_at'],
] as const;

export function createAccountData(pool: Pool) {
  return {
    /** Idempotent: an unknown id is done. One transaction; sessions cascade, what stays loses the id. */
    async erase(_sub: string, { userId }: { userId: string | null }) {
      if (!userId) return;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `DELETE FROM games g WHERE host_id = $1 AND status <> 'live' AND NOT EXISTS (SELECT 1 FROM game_players p WHERE p.game_id = g.id)`,
          [userId],
        );
        await client.query(
          `DELETE FROM quizzes q WHERE created_by = $1
             AND NOT EXISTS (SELECT 1 FROM games g WHERE g.quiz_id = q.id)
             AND NOT EXISTS (SELECT 1 FROM play_runs r WHERE r.quiz_id = q.id)
             AND NOT EXISTS (SELECT 1 FROM practice_runs r WHERE r.quiz_id = q.id)`,
          [userId],
        );
        await client.query('DELETE FROM posts WHERE created_by = $1', [userId]);
        await client.query('DELETE FROM users WHERE id = $1', [userId]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },

    /** The account row and what the person authored, as metadata (titles, not bodies). No sessions. */
    async export(_sub: string, { userId }: { userId: string | null }) {
      if (!userId) return { product: 'hgmk', user: null };
      const [user] = (await pool.query('SELECT id, email, name, created_at FROM users WHERE id = $1', [userId])).rows;
      if (!user) return { product: 'hgmk', user: null };
      const authored: Record<string, unknown[]> = {};
      for (const [table, column, columns] of AUTHORED) {
        authored[table] = (await pool.query(`SELECT ${columns} FROM ${table} WHERE ${column} = $1 ORDER BY 1`, [userId])).rows;
      }
      return { product: 'hgmk', user, authored };
    },
  };
}
