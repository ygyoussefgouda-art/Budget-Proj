-- 3.3.0: the app's theme, saved on the account. Racing Green (the default, with its five accents) or Dark Aero
-- (its own fixed blue-teal palette; accents don't apply). Existing accounts keep Racing Green.
ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'racing-green'
  CHECK (theme IN ('racing-green', 'dark-aero'));
