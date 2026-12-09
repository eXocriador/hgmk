-- migrate:up

-- Events of the academic year: who runs one, the Arena quiz held at it, and how
-- precise its date is. 'time' shows the hours; 'day' a whole day; 'deadline'
-- reads "until <day>"; 'month' a whole month. Non-'time' rows span local
-- midnight to 23:59:59, so the upcoming/past split stays on coalesce(ends_at, starts_at).
ALTER TABLE events
  ADD COLUMN organizer text,
  ADD COLUMN quiz_id uuid REFERENCES quizzes (id) ON DELETE SET NULL,
  ADD COLUMN dates text NOT NULL DEFAULT 'time' CHECK (dates IN ('time', 'day', 'deadline', 'month'));

-- migrate:down
ALTER TABLE events DROP COLUMN dates, DROP COLUMN quiz_id, DROP COLUMN organizer;
