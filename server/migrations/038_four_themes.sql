-- 6.0.0 (owner): four themes. Denim is gone, its accounts move to Silver; Saffron is gone, its accounts (and any theme not
-- listed) move to Racing Green, the default. Nothing else about the account changes.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
UPDATE users SET theme = 'silver' WHERE theme = 'denim';
UPDATE users SET theme = 'racing-green' WHERE theme NOT IN ('racing-green', 'crimson', 'sea-glass', 'silver');
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'crimson', 'sea-glass', 'silver'));
