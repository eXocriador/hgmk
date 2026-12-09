-- migrate:up

-- Event quiz styling (@hgmk/protocol QUIZ_THEMES): palette, backdrop and
-- texts of the solo game `/play`. NULL is the regular portal look. The first
-- one is Halloween 2026 (a "cursed manor": half the answers right escapes).
ALTER TABLE quizzes ADD COLUMN theme text CHECK (theme IN ('halloween'));

-- migrate:down
ALTER TABLE quizzes DROP COLUMN theme;

