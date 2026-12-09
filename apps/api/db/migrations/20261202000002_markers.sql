-- One-time facts of this database, by name. `demo_seeded`: the demo content (DEMO_CONTENT=true) was inserted once
-- and is never inserted again, even after the admin deletes it.

-- migrate:up
CREATE TABLE markers (
  name text PRIMARY KEY,
  at   timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE markers;
