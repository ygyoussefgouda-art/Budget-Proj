-- 3.2.0 Repeating shared bills in a group (rent, internet, a weekly cleaner).
-- Owner's choices (2026-11-30): ask first (a due bill shows "Add / Skip"; Add opens the shared-expense form
-- filled in, so the amount can change), monthly or weekly, only who set it up or pays it changes it
-- (the group owner can always remove it), "Add your share to your budget?" asked every time as usual.

CREATE TABLE group_bills (
  id          BIGSERIAL PRIMARY KEY,
  group_id    BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_by  BIGINT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
  paid_by     BIGINT NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
  amount      BIGINT NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL DEFAULT '',
  split       TEXT NOT NULL CHECK (split IN ('equal', 'shares', 'exact')),
  -- Who is in the split, as sent by the app: [{ memberId, weight?, share? }]
  parts       JSONB NOT NULL,
  every       TEXT NOT NULL CHECK (every IN ('month', 'week')),
  -- month: day 1–31 (29–31 fall back to the month's last day); week: 0 = Sunday … 6 = Saturday
  day         SMALLINT NOT NULL,
  start_date  DATE NOT NULL,
  paused      BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ,
  CHECK ((every = 'month' AND day BETWEEN 1 AND 31) OR (every = 'week' AND day BETWEEN 0 AND 6))
);
CREATE INDEX group_bills_group_idx ON group_bills(group_id);

-- Each due date that was handled (added or skipped). The primary key means one date can't be added twice,
-- even when two people tap Add at the same moment.
CREATE TABLE group_bill_dates (
  bill_id    BIGINT NOT NULL REFERENCES group_bills(id) ON DELETE CASCADE,
  due_date   DATE NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('added', 'skipped')),
  expense_id BIGINT REFERENCES group_expenses(id) ON DELETE SET NULL,
  handled_by BIGINT REFERENCES group_members(id) ON DELETE SET NULL,
  handled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bill_id, due_date)
);
