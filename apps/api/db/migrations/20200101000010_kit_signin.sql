-- Sign-in: the link of a person to the identity provider's subject (the column is renamed to `subject` in
-- 20261202000001_users_subject) and the service's own sessions, `account_sessions`. Additive and idempotent: it runs
-- on a fresh database and on one that still has the first library's tables, which it reads once (backfill) and
-- never changes. No `users` row is inserted, deleted or renumbered.

-- migrate:up
CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text,
  email          text NOT NULL,
  email_verified boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS name           text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at     timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS exo_sub        text;
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_exo_sub_key ON users (exo_sub) WHERE exo_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash     text NOT NULL UNIQUE,
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  level          text NOT NULL CHECK (level IN ('owner', 'admin', 'member')),
  refresh_token  bytea NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  checked_at     timestamptz NOT NULL DEFAULT now(),
  next_check_at  timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  ip             text,
  user_agent     text
);
CREATE INDEX IF NOT EXISTS account_sessions_user_idx ON account_sessions (user_id);

-- Backfill from the first library's identities; a user with two identities of the provider stops the migration.
DO $$ BEGIN
  IF to_regclass('identities') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM identities WHERE provider = 'exo' GROUP BY user_id HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'kit_signin: a user has more than one exo identity';
    END IF;
    UPDATE users u SET exo_sub = i.provider_id
      FROM identities i WHERE i.user_id = u.id AND i.provider = 'exo' AND u.exo_sub IS NULL;
  END IF;
END $$;

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'no rollback: 20200101000010_kit_signin'; END $$;
