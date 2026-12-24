-- +goose Up
-- #4284: the mail that says there is something to agree to. On its own,
-- because a new enum value cannot be used in the transaction that adds it.
ALTER TYPE contract_notice_kind ADD VALUE 'hours_added';

-- +goose Down
SELECT 1;
