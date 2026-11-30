-- 3.4.0: accents are gone (owner). The four accent colours became themes of their own next to Racing Green and
-- Dark Aero, each with its own palette, surface style and light/dark versions: Midnight Ink (was the blue accent),
-- Velvet (mauve), Graphite (slate) and Espresso (coffee). Accounts that used one keep the same colours as a theme.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_theme_check;
UPDATE users SET theme = CASE accent
  WHEN 'blue' THEN 'midnight-ink'
  WHEN 'mauve' THEN 'velvet'
  WHEN 'slate' THEN 'graphite'
  WHEN 'coffee' THEN 'espresso'
  ELSE theme END
WHERE theme = 'racing-green';
UPDATE users SET accent = 'green';
ALTER TABLE users ADD CONSTRAINT users_theme_check
  CHECK (theme IN ('racing-green', 'dark-aero', 'midnight-ink', 'velvet', 'graphite', 'espresso'));
