-- +goose Up
-- #4319: a person brings free Credits once ever (ADR-0067). The grant row
-- names the Staff member it was given for, and the unique index refuses a
-- second row for that person at any Practice. NULL is distinct, so the
-- rows that are nobody's grant are not held to it.
ALTER TABLE credit_ledger ADD COLUMN granted_to_staff_id uuid REFERENCES staff (id);
CREATE UNIQUE INDEX credit_ledger_one_grant_per_staff ON credit_ledger (granted_to_staff_id);

-- +goose Down
DROP INDEX credit_ledger_one_grant_per_staff;
ALTER TABLE credit_ledger DROP COLUMN granted_to_staff_id;
