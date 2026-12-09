-- migrate:up

-- A solo quiz by QR code at an event: `/play` without a PIN starts ONE quiz at
-- once, everyone at their own pace, one attempt per player. Which quiz and from
-- what hour: the `play_event` row (one for everything).
CREATE TABLE play_event (
  id       smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  quiz_id  uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  opens_at timestamptz NOT NULL DEFAULT now()
);

-- An attempt's progress: `current` is the question now in front of the player;
-- `asked_at` is when the server showed it (the server counts the timer and the
-- speed bonus, so reloading the page gives no time back).
CREATE TABLE play_runs (
  quiz_id     uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  player_id   uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  current     int NOT NULL DEFAULT 0,
  asked_at    timestamptz,
  points      int NOT NULL DEFAULT 0,
  correct     int NOT NULL DEFAULT 0,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  PRIMARY KEY (quiz_id, player_id)
);
CREATE INDEX play_runs_board ON play_runs (quiz_id, points DESC);

CREATE TABLE play_answers (
  quiz_id    uuid NOT NULL,
  player_id  uuid NOT NULL,
  q_index    int NOT NULL,
  answer     jsonb,
  accuracy   real,
  points     int NOT NULL,
  elapsed_ms int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, player_id, q_index),
  FOREIGN KEY (quiz_id, player_id) REFERENCES play_runs(quiz_id, player_id) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE play_answers, play_runs, play_event;
