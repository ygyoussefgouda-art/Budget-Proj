-- 3.0.0 Phase E (owner's choice after the critique): group payments are two-step, like loan requests.
-- The payer marks "I paid"; it counts once the person paid confirms ("Got it"). A payment recorded by the
-- person who received it counts straight away (they are the one confirming).
ALTER TABLE group_settlements ADD COLUMN confirmed_at TIMESTAMPTZ;
UPDATE group_settlements SET confirmed_at = created_at;
