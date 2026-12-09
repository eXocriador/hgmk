-- The account tables of the first sign-in library: users, identities, sessions, verification. Applied before the
-- portal's own migrations, which reference users. Idempotent on purpose (IF NOT EXISTS everywhere): it runs on an
-- empty database and on one that already has these tables. identities, sessions and verification are dropped later
-- (20261127000002_drop_better_auth); the sign-in of today lives in 20200101000010_kit_signin.
-- The 20200101 prefix is an ordering floor, not a date.

-- migrate:up
CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text,
  login          text,
  email          text NOT NULL,
  email_verified boolean NOT NULL DEFAULT false,
  avatar_url     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS name           text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login          text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email          text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url     text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at     timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at     timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));

CREATE TABLE IF NOT EXISTS identities (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider                 text NOT NULL,
  provider_id              text NOT NULL,
  user_id                  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  password                 text,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE identities ADD COLUMN IF NOT EXISTS id                       uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE identities ADD COLUMN IF NOT EXISTS password                 text;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS access_token             text;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS refresh_token            text;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS id_token                 text;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS access_token_expires_at  timestamptz;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS refresh_token_expires_at timestamptz;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS scope                    text;
ALTER TABLE identities ADD COLUMN IF NOT EXISTS created_at               timestamptz NOT NULL DEFAULT now();
ALTER TABLE identities ADD COLUMN IF NOT EXISTS updated_at               timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS identities_provider_key ON identities (provider, provider_id);
CREATE INDEX IF NOT EXISTS identities_user_idx ON identities (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token           text NOT NULL,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  ip              text,
  user_agent      text,
  impersonated_by uuid
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS token           text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS updated_at      timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip              text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent      text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS impersonated_by uuid;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_key ON sessions (token);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS verification (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  value      text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification (identifier);
CREATE INDEX IF NOT EXISTS verification_expires_idx ON verification (expires_at);

-- migrate:down
-- No rollback: the migration is convergent, so "undo" could drop tables that hold accounts.
DO $$ BEGIN RAISE EXCEPTION 'no rollback: 20200101000001_kit_auth'; END $$;
