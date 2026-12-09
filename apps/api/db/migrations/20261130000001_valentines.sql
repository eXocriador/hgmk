-- migrate:up

-- The valentine box of the student council (14 February). One settings row: open while
-- opens_at <= now() < closes_at; NULL dates keep it closed, the admin opens it.
CREATE TABLE valentine_box (
  id         int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  opens_at   timestamptz,
  closes_at  timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO valentine_box (id) VALUES (1);

-- to_name NULL = to everyone. Anonymous hides the author from everyone but the admin.
-- The media file is data/valentines/<id>.<ext>; nothing reaches the projector before 'approved'.
CREATE TABLE valentines (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id   uuid NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  to_name     text,
  body        text NOT NULL DEFAULT '',
  anonymous   boolean NOT NULL,
  media_kind  text CHECK (media_kind IN ('image', 'video', 'audio')),
  media_ext   text,
  media_size  bigint,
  link        text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX valentines_status ON valentines (status, created_at);
CREATE INDEX valentines_player ON valentines (player_id, created_at DESC);

-- migrate:down
DROP TABLE valentines, valentine_box;
