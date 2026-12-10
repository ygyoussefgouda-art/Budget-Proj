-- 5.2.2 (owner: deep-red roses, named Crimson, with nothing left of the stone theme it replaces): the theme gets the new
-- id 'crimson'. Every account on a theme that is no longer in the list (only the stone theme's) moves to Crimson.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
UPDATE users SET theme = 'crimson' WHERE theme NOT IN ('racing-green', 'aubergine', 'denim', 'sea-glass');
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'aubergine', 'crimson', 'denim', 'sea-glass'));