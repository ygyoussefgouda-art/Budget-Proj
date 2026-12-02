-- Owner (after 3.6.9): "remove midnight purple entirely and replace it with denim". Midnight Ink (shown for a short
-- while as Midnight Purple, id 'midnight-ink') is gone; accounts that used it move to Denim. Nothing else changes.
UPDATE users SET theme = 'denim' WHERE theme = 'midnight-ink';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'velvet', 'graphite', 'espresso', 'denim'));
