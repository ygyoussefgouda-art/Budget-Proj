-- Owner (after 3.6.9): "add denim". A new theme; 'midnight-ink' stays as the id of the recoloured Midnight Purple.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'midnight-ink', 'velvet', 'graphite', 'espresso', 'denim'));
