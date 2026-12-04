-- 3.11.0: planned expenses. "Dentist on the 12th, about 500": saved ahead, and on the day the app asks how it went
-- (Add with the real amount, or "Didn't happen"). The APK can also put it in the phone's calendar (no data kept there).
CREATE TABLE planned_expenses (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- CASCADE only so backup-restore/reset can clear categories; the API refuses to delete a category with open plans.
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  due_date    DATE NOT NULL,
  amount      BIGINT NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'added', 'skipped')),
  expense_id  BIGINT REFERENCES expenses(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at  TIMESTAMPTZ
);
CREATE INDEX planned_expenses_user_idx ON planned_expenses(user_id, status, due_date);
