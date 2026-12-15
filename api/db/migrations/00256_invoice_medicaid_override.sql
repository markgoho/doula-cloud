-- +goose Up
-- #3478 (spec #3461): an Invoice on an Engagement with a Medicaid Payer is
-- refused unless an Owner states it is for a service the program does not
-- cover. That statement is an Activity entry (who, when, which service);
-- the Invoice carries a reference to it, so "why was this Medicaid Client
-- billed?" has an answer from the Invoice itself. NULL on every Invoice
-- raised the ordinary way.
ALTER TABLE invoices ADD COLUMN medicaid_override_activity_id uuid REFERENCES activity (id);

-- +goose Down
ALTER TABLE invoices DROP COLUMN medicaid_override_activity_id;
