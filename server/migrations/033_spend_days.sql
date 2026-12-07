-- 5.0.2: the days of the week a user goes out (work, uni) and spends.
-- A bit mask: bit 0 = Sunday ... bit 6 = Saturday. 127 = every day (the old behaviour).
-- The daily amount divides what's left by the going-out days left in the budget month.
ALTER TABLE users
  ADD COLUMN spend_days INTEGER NOT NULL DEFAULT 127
  CHECK (spend_days BETWEEN 1 AND 127);
