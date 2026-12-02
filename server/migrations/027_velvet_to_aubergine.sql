-- After 3.9.10 (owner: "remove velvet and make it a dark purple"): Velvet is gone; accounts that used it move to the
-- new dark purple theme ('aubergine'). Nothing else about the account changes.
UPDATE users SET theme = 'aubergine' WHERE theme = 'velvet';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'aubergine', 'graphite', 'espresso', 'denim', 'sea-glass'));
