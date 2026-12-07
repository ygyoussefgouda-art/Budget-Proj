-- 4.2.2 bank statement import, and the category memory both the import and (4.3.0) payment drafts use.

-- "This shop is Food": learned when the user saves an imported or found payment with a category.
-- pattern = the description lower-cased, spaces collapsed, digits and reference numbers removed.
CREATE TABLE merchant_rules (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern      TEXT NOT NULL,
  category_id  BIGINT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  hits         INT NOT NULL DEFAULT 1,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, pattern)
);

-- One row per import, so the whole import can be undone.
CREATE TABLE import_batches (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id  BIGINT REFERENCES accounts(id) ON DELETE SET NULL,
  source      TEXT NOT NULL DEFAULT '',
  rows        INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX import_batches_user_idx ON import_batches(user_id, id);

-- import_key: a hash of the statement row made by the app, so importing the same file twice adds nothing.
ALTER TABLE expenses ADD COLUMN import_batch_id BIGINT REFERENCES import_batches(id) ON DELETE SET NULL;
ALTER TABLE expenses ADD COLUMN import_key TEXT;
CREATE UNIQUE INDEX expenses_import_key_idx ON expenses(user_id, import_key) WHERE import_key IS NOT NULL;
CREATE INDEX expenses_import_batch_idx ON expenses(import_batch_id) WHERE import_batch_id IS NOT NULL;

ALTER TABLE incomes ADD COLUMN import_batch_id BIGINT REFERENCES import_batches(id) ON DELETE SET NULL;
ALTER TABLE incomes ADD COLUMN import_key TEXT;
CREATE UNIQUE INDEX incomes_import_key_idx ON incomes(user_id, import_key) WHERE import_key IS NOT NULL;
CREATE INDEX incomes_import_batch_idx ON incomes(import_batch_id) WHERE import_batch_id IS NOT NULL;
