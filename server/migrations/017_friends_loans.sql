-- 3.0.0 Phase D (docs/PLAN-3.0.md, Part 3): friends, linked loans, loan requests between friends.

-- Friends: one row per pair of accounts. A request by exact username; the other person accepts.
CREATE TABLE friendships (
  id          BIGSERIAL PRIMARY KEY,
  requester   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  CHECK (requester <> addressee)
);
CREATE UNIQUE INDEX friendships_pair ON friendships (LEAST(requester, addressee), GREATEST(requester, addressee));
CREATE INDEX friendships_addressee_idx ON friendships(addressee);

-- Linked loans: one link per pair of accounts. A loan entry with a link_id is one shared record: it belongs to
-- the account that wrote it (user_id) and the other account reads it with the direction flipped. Nothing is copied.
CREATE TABLE loan_links (
  id         BIGSERIAL PRIMARY KEY,
  user_low   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_low < user_high),
  UNIQUE (user_low, user_high)
);
ALTER TABLE loan_entries ADD COLUMN link_id BIGINT REFERENCES loan_links(id) ON DELETE SET NULL;
CREATE INDEX loan_entries_link_idx ON loan_entries(link_id) WHERE link_id IS NOT NULL;

-- Asking a friend for a loan: requested -> approved | declined | cancelled -> sent -> received.
CREATE TABLE loan_requests (
  id            BIGSERIAL PRIMARY KEY,
  borrower      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lender        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount        BIGINT NOT NULL CHECK (amount > 0),
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'requested'
                CHECK (status IN ('requested', 'approved', 'declined', 'cancelled', 'sent', 'received')),
  reason        TEXT NOT NULL DEFAULT '',
  loan_entry_id BIGINT REFERENCES loan_entries(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (borrower <> lender)
);
CREATE INDEX loan_requests_borrower_idx ON loan_requests(borrower, updated_at DESC);
CREATE INDEX loan_requests_lender_idx ON loan_requests(lender, updated_at DESC);

-- The transfer screenshot (e.g. shared from InstaPay). Only the two people in the request can open it.
-- Counts towards the uploader's receipt storage.
CREATE TABLE loan_proofs (
  request_id BIGINT PRIMARY KEY REFERENCES loan_requests(id) ON DELETE CASCADE,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL,
  size       INT NOT NULL,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
