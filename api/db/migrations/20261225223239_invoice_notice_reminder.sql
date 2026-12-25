-- +goose Up
-- #3299: the mail that reminds a Client of an unpaid Invoice. On its own,
-- because a new enum value cannot be used in the transaction that adds it.
ALTER TYPE invoice_notice_kind ADD VALUE 'reminder';

-- +goose Down
SELECT 1;
