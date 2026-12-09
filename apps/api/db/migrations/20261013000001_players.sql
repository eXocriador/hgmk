-- migrate:up

-- A player without an email: a name, a colour and an avatar. The browser keeps a
-- secret key (localStorage), the database only its sha256. Accounts (`users`)
-- remain for the admin only: host and editor.
CREATE TABLE players (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash bytea NOT NULL UNIQUE,
  name       text NOT NULL,
  color      text NOT NULL,
  avatar     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz NOT NULL DEFAULT now()
);

-- No game, forecast or solo run had been played before this step (checked
-- 2026-10-13), so the columns change without moving data.
ALTER TABLE game_players DROP COLUMN user_id, DROP COLUMN guest_key,
  ADD COLUMN player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  ADD COLUMN color text NOT NULL DEFAULT 'sky',
  ADD COLUMN avatar text NOT NULL DEFAULT 'fox',
  ADD CONSTRAINT game_players_game_player UNIQUE (game_id, player_id);
CREATE INDEX game_players_player ON game_players (player_id);

ALTER TABLE practice_runs DROP COLUMN user_id,
  ADD COLUMN player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE;
CREATE INDEX practice_runs_player ON practice_runs (player_id, created_at DESC);

ALTER TABLE forecasts DROP CONSTRAINT forecasts_pkey, DROP COLUMN user_id,
  ADD COLUMN player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  ADD PRIMARY KEY (player_id, day);

-- The name is now the player's; groups were never used (empty from day one).
DROP TABLE profiles, groups;

-- Materials are no longer behind sign-in: the portal is open.
UPDATE files SET public = true;

-- migrate:down
CREATE TABLE groups (
  name       text PRIMARY KEY,
  specialty  text,
  sort       int NOT NULL DEFAULT 0
);
CREATE TABLE profiles (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  group_name   text REFERENCES groups(name) ON UPDATE CASCADE ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
DELETE FROM forecasts;
ALTER TABLE forecasts DROP CONSTRAINT forecasts_pkey, DROP COLUMN player_id,
  ADD COLUMN user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ADD PRIMARY KEY (user_id, day);
DELETE FROM practice_runs;
ALTER TABLE practice_runs DROP COLUMN player_id,
  ADD COLUMN user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX practice_runs_user ON practice_runs (user_id, created_at DESC);
ALTER TABLE game_players DROP CONSTRAINT game_players_game_player, DROP COLUMN player_id,
  DROP COLUMN color, DROP COLUMN avatar,
  ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN guest_key text,
  ADD CONSTRAINT game_players_game_id_user_id_key UNIQUE (game_id, user_id),
  ADD CONSTRAINT game_players_game_id_guest_key_key UNIQUE (game_id, guest_key);
CREATE INDEX game_players_user ON game_players (user_id);
DROP TABLE players;
