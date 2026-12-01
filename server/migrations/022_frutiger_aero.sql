-- 3.5.0: Frutiger Aero becomes a theme of its own (owner), always light; Dark Aero is always dark.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'dark-aero', 'frutiger-aero', 'midnight-ink', 'velvet', 'graphite', 'espresso'));
