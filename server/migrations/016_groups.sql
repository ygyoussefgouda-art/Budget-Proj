-- 3.0.0: Shared budgets with friends (docs/PLAN-3.0.md, Part 2).
-- A group is a shared list of spending between accounts. Groups break the "one user_id per row" rule on purpose:
-- every group route checks membership first (server/src/groups.ts, `member`).
-- Amounts are in the group's currency, in minor units, like everything else.
-- Members have their own id: expenses and shares point at the member, not the account, so when someone deletes
-- their account (user_id becomes NULL) their past amounts stay and the others' balances still add up.

CREATE TABLE groups (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  currency    TEXT NOT NULL,
  created_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ
);

CREATE TABLE group_members (
  id           BIGSERIAL PRIMARY KEY,
  group_id     BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  role         TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  -- invited = asked by username, not accepted yet; left = no longer in the group (amounts kept)
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'left')),
  display_name TEXT NOT NULL,
  invited_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  joined_at    TIMESTAMPTZ,
  left_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX group_members_one_per_user ON group_members(group_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX group_members_user_idx ON group_members(user_id);

-- Invite links/codes: only the hash is stored (like reset codes); they expire and can be revoked.
CREATE TABLE group_invites (
  id         BIGSERIAL PRIMARY KEY,
  group_id   BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL UNIQUE,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  uses       INT NOT NULL DEFAULT 0
);
CREATE INDEX group_invites_group_idx ON group_invites(group_id);

CREATE TABLE group_expenses (
  id          BIGSERIAL PRIMARY KEY,
  group_id    BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  paid_by     BIGINT NOT NULL REFERENCES group_members(id),
  amount      BIGINT NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL DEFAULT '',
  date        DATE NOT NULL,
  split       TEXT NOT NULL DEFAULT 'equal' CHECK (split IN ('equal', 'shares', 'exact')),
  created_by  BIGINT NOT NULL REFERENCES group_members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ,
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX group_expenses_group_idx ON group_expenses(group_id, date DESC, id DESC);

-- Who owes what of each expense. The shares add up to the amount (checked by the server).
CREATE TABLE group_expense_shares (
  expense_id BIGINT NOT NULL REFERENCES group_expenses(id) ON DELETE CASCADE,
  member_id  BIGINT NOT NULL REFERENCES group_members(id),
  share      BIGINT NOT NULL CHECK (share >= 0),
  weight     INT CHECK (weight IS NULL OR weight > 0), -- "by shares": how many parts this person has
  PRIMARY KEY (expense_id, member_id)
);
CREATE INDEX group_expense_shares_member_idx ON group_expense_shares(member_id);

-- Settling up: "Omar paid Sara 220". Phase D.
CREATE TABLE group_settlements (
  id          BIGSERIAL PRIMARY KEY,
  group_id    BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  from_member BIGINT NOT NULL REFERENCES group_members(id),
  to_member   BIGINT NOT NULL REFERENCES group_members(id),
  amount      BIGINT NOT NULL CHECK (amount > 0),
  date        DATE NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  created_by  BIGINT NOT NULL REFERENCES group_members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  CHECK (from_member <> to_member)
);
CREATE INDEX group_settlements_group_idx ON group_settlements(group_id);

-- Who changed what, so nobody can quietly change an amount.
CREATE TABLE group_activity (
  id         BIGSERIAL PRIMARY KEY,
  group_id   BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  member_id  BIGINT REFERENCES group_members(id),
  kind       TEXT NOT NULL,
  detail     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX group_activity_group_idx ON group_activity(group_id, id DESC);

-- Your own share of a shared expense, when you choose to add it to your budget (Phase D).
ALTER TABLE expenses ADD COLUMN group_expense_id BIGINT REFERENCES group_expenses(id) ON DELETE SET NULL;
