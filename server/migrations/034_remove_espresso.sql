-- 5.0.7 (owner: "remove espresso from everywhere"): Espresso is gone; accounts that used it move to Denim, which became
-- black denim with a khaki band at the same time. Nothing else about the account changes.
UPDATE users SET theme = 'denim' WHERE theme = 'espresso';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'aubergine', 'graphite', 'denim', 'sea-glass'));
