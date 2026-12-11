-- 5.4.0 (owner picked it from ten ideas): Saffron replaces Aubergine Ink. Accounts on any theme outside the list move to it.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
UPDATE users SET theme = 'saffron' WHERE theme NOT IN ('racing-green', 'crimson', 'denim', 'sea-glass');
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'saffron', 'crimson', 'denim', 'sea-glass'));
