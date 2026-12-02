-- 3.9.10 (owner picked it from five ideas): the Sea Glass theme.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'velvet', 'graphite', 'espresso', 'denim', 'sea-glass'));
