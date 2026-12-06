-- 4.0.0: accounts ("where my money is"): Cash, a bank, a wallet... Each has the balance the user typed on the day they
-- added it (start_balance on start_date); movements from that day on change it. Older entries never count
-- (owner: "start from today"). Entries without an account (everything before 4.0.0, group shares) count nowhere.
CREATE TABLE accounts (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('cash', 'bank', 'wallet', 'other')),
  start_balance BIGINT NOT NULL DEFAULT 0,
  start_date    DATE NOT NULL,
  sort          INT NOT NULL DEFAULT 0,
  archived      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX accounts_user_idx ON accounts(user_id, sort, id);

-- Which account a movement used. The API refuses to delete an account still in use (archive it instead); SET NULL only
-- so backup-restore and reset can clear accounts.
ALTER TABLE expenses ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE incomes ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE goal_entries ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE loan_entries ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE recurring_rules ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE planned_expenses ADD COLUMN account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;
-- The month's fixed income lands in this account on the first day of the budget month.
ALTER TABLE month_budgets ADD COLUMN income_account_id BIGINT REFERENCES accounts(id) ON DELETE SET NULL;

CREATE INDEX expenses_account_idx ON expenses(account_id) WHERE account_id IS NOT NULL;
CREATE INDEX incomes_account_idx ON incomes(account_id) WHERE account_id IS NOT NULL;
CREATE INDEX goal_entries_account_idx ON goal_entries(account_id) WHERE account_id IS NOT NULL;
CREATE INDEX loan_entries_account_idx ON loan_entries(account_id) WHERE account_id IS NOT NULL;

-- Moving money between your own accounts (e.g. a cash withdrawal): not spending.
CREATE TABLE account_transfers (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_account_id   BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount          BIGINT NOT NULL CHECK (amount > 0),
  date            DATE NOT NULL,
  note            TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_account_id <> to_account_id)
);
CREATE INDEX account_transfers_user_idx ON account_transfers(user_id, date);

-- "Fix balance": what the bank shows minus what Masrofy worked out, kept as a signed correction.
CREATE TABLE account_adjustments (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount     BIGINT NOT NULL CHECK (amount <> 0),
  date       DATE NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX account_adjustments_user_idx ON account_adjustments(user_id, date);
