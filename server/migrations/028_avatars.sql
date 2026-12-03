-- 3.11 profile pictures: one small square photo per account (cropped and resized in the app before upload).
-- Seen by the account itself, its accepted friends and people it shares a group with (server/src/avatars.ts).
CREATE TABLE user_avatars (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
