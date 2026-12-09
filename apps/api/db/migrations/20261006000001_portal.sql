-- migrate:up

-- A student's profile next to users: the name others see, and the group.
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

-- ── Arena ──────────────────────────────────────────────────────────────────
-- Questions are a jsonb array (@hgmk/protocol Question[]): a quiz is edited and
-- saved whole, and a game takes a SNAPSHOT of its questions, so a later edit of
-- the quiz never rewrites the archive of games already played.
CREATE TABLE quizzes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  topic       text,
  questions   jsonb NOT NULL DEFAULT '[]',
  published   boolean NOT NULL DEFAULT false,
  practice    boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE games (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id     uuid REFERENCES quizzes(id) ON DELETE SET NULL,
  title       text NOT NULL,
  mode        text NOT NULL CHECK (mode IN ('solo', 'teams')),
  teams       text[] NOT NULL DEFAULT '{}',
  pin         text NOT NULL,
  status      text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'finished', 'aborted')),
  questions   jsonb NOT NULL,
  -- What everyone saw after each question (RevealStats[]), for the archive.
  reveals     jsonb NOT NULL DEFAULT '[]',
  host_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  finished_at timestamptz
);
CREATE INDEX games_finished ON games (finished_at DESC) WHERE status = 'finished';
CREATE UNIQUE INDEX games_live_pin ON games (pin) WHERE status = 'live';

CREATE TABLE game_players (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id  uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  -- A signed-in player has user_id; a guest only a name and a browser key.
  user_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  guest_key text,
  name     text NOT NULL,
  team     text,
  points   int NOT NULL DEFAULT 0,
  rank     int,
  UNIQUE (game_id, user_id),
  UNIQUE (game_id, guest_key)
);
CREATE INDEX game_players_user ON game_players (user_id);

CREATE TABLE game_answers (
  game_id    uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id  uuid NOT NULL REFERENCES game_players(id) ON DELETE CASCADE,
  q_index    int NOT NULL,
  answer     jsonb NOT NULL,
  accuracy   real,
  points     int NOT NULL,
  elapsed_ms int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, player_id, q_index)
);

-- A solo run of an archived quiz: not counted in the season rating.
CREATE TABLE practice_runs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id    uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points     int NOT NULL,
  max_points int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX practice_runs_user ON practice_runs (user_id, created_at DESC);

-- ── Portal ─────────────────────────────────────────────────────────────────
CREATE TABLE posts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title        text NOT NULL,
  body         text NOT NULL DEFAULT '',
  pinned       boolean NOT NULL DEFAULT false,
  published_at timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX posts_feed ON posts (pinned DESC, published_at DESC);

CREATE TABLE events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  place       text,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_starts ON events (starts_at);

-- Guide and FAQ: Markdown pages at /info/<slug>.
CREATE TABLE pages (
  slug       text PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]+$'),
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  sort       int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Files on disk (data/files/<id>): question images and materials.
CREATE TABLE files (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  mime       text NOT NULL,
  size       bigint NOT NULL,
  -- Question images are seen by guests of a live game too; materials only after sign-in.
  public     boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE materials (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  specialty   text NOT NULL,
  course      int NOT NULL CHECK (course BETWEEN 1 AND 4),
  subject     text NOT NULL,
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  file_id     uuid REFERENCES files(id) ON DELETE SET NULL,
  url         text,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX materials_tree ON materials (specialty, course, subject);

-- ── Forecasters' league ─────────────────────────────────────────────────────
-- A forecast for `day` in the league's city; the actuals come from Open-Meteo the next day.
CREATE TABLE forecasts (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  t_max      real NOT NULL,
  t_min      real NOT NULL,
  rain       boolean NOT NULL,
  wind_max   real NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE observations (
  day        date PRIMARY KEY,
  t_max      real NOT NULL,
  t_min      real NOT NULL,
  precip_mm  real NOT NULL,
  wind_max   real NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE observations, forecasts, materials, files, pages, events, posts,
  practice_runs, game_answers, game_players, games, quizzes, profiles, groups;
