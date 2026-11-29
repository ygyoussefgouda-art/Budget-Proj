-- 2.8.0
-- The look changed from Night + Lime to Racing Green Tonal (owner, 2026-11-29), and the five accents became muted
-- tonal pairs. Saved accents move to their nearest pair: lime -> green (the new default), sky -> blue,
-- violet and pink -> mauve, lemon -> coffee.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_accent_check;
UPDATE users SET accent = CASE accent
  WHEN 'sky' THEN 'blue'
  WHEN 'violet' THEN 'mauve'
  WHEN 'pink' THEN 'mauve'
  WHEN 'lemon' THEN 'coffee'
  ELSE 'green'
END;
ALTER TABLE users ALTER COLUMN accent SET DEFAULT 'green';
ALTER TABLE users ADD CONSTRAINT users_accent_check CHECK (accent IN ('green', 'blue', 'mauve', 'slate', 'coffee'));
