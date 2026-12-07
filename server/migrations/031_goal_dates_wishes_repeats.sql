-- 4.1.5 (owner picked them):
-- a savings goal can have a date to reach it by;
ALTER TABLE goals ADD COLUMN target_date DATE;

-- "Can I afford it?": things the user wants, with a price and an optional think-it-over date;
CREATE TABLE wishes (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  price       BIGINT NOT NULL CHECK (price > 0),
  note        TEXT NOT NULL DEFAULT '',
  wait_until  DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX wishes_user_idx ON wishes(user_id, id);

-- and repeating payments the user said are not recurring (matched by the lower-cased description),
-- so "Looks like it repeats" doesn't ask about them again.
CREATE TABLE recurring_dismissals (
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, pattern)
);
