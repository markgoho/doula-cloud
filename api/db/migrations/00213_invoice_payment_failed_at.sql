-- +goose Up
-- #3446: a bank debit that bounces days after the Client paid. Her Invoice
-- goes back to open with nothing on its way, and without a fact beside it
-- the portal shows the pay form as if she had never tried. Set by the
-- Connect webhook's payment_intent.payment_failed, cleared by
-- payment_intent.processing, payment_intent.canceled and a successful
-- payment. A reader counts it only while the Invoice is open and nothing is
-- on its way. Nullable with no DEFAULT: NULL is "no failed attempt".
ALTER TABLE invoices ADD COLUMN payment_failed_at timestamptz;

-- +goose Down
ALTER TABLE invoices DROP COLUMN payment_failed_at;
