-- 3.6.9 (owner: "entirely remove the Aero themes"): Dark Aero and Frutiger Aero are gone.
-- Accounts that used one go back to Racing Green (the default); nothing else about the account changes.
UPDATE users SET theme = 'racing-green' WHERE theme IN ('dark-aero', 'frutiger-aero');
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'midnight-ink', 'velvet', 'graphite', 'espresso'));
