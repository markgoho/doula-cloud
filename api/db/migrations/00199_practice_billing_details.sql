-- +goose Up
-- #3390: the Practice's billing details, which a Superbill's provider block
-- reads (#3378). Every column is optional: an Owner or Admin enters them
-- once in Practice settings, and a Superbill refuses to issue until the ones
-- it needs are present (that check belongs to the issue ticket). The address
-- uses the same five-column shape as a Client's. The EIN and the
-- organization NPI are validated by the API, so the columns hold exactly
-- what the API accepted. next_superbill_sequence numbers a Practice's
-- Superbills apart from its Invoices, as next_invoice_sequence does.

ALTER TABLE practices ADD COLUMN billing_name                text;
ALTER TABLE practices ADD COLUMN billing_address_line1       text;
ALTER TABLE practices ADD COLUMN billing_address_line2       text;
ALTER TABLE practices ADD COLUMN billing_address_locality    text;
ALTER TABLE practices ADD COLUMN billing_address_region      text;
ALTER TABLE practices ADD COLUMN billing_address_postal_code text;
ALTER TABLE practices ADD COLUMN billing_phone               text;
ALTER TABLE practices ADD COLUMN billing_ein                 text;
ALTER TABLE practices ADD COLUMN billing_npi                 text;
ALTER TABLE practices ADD COLUMN next_superbill_sequence     integer NOT NULL DEFAULT 1;

-- +goose Down
ALTER TABLE practices DROP COLUMN next_superbill_sequence;
ALTER TABLE practices DROP COLUMN billing_npi;
ALTER TABLE practices DROP COLUMN billing_ein;
ALTER TABLE practices DROP COLUMN billing_phone;
ALTER TABLE practices DROP COLUMN billing_address_postal_code;
ALTER TABLE practices DROP COLUMN billing_address_region;
ALTER TABLE practices DROP COLUMN billing_address_locality;
ALTER TABLE practices DROP COLUMN billing_address_line2;
ALTER TABLE practices DROP COLUMN billing_address_line1;
ALTER TABLE practices DROP COLUMN billing_name;
