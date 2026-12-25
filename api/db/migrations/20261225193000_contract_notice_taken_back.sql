-- +goose Up
-- #4718: the mail that says a sent Contract was taken back. On its own,
-- because a new enum value cannot be used in the transaction that adds it.
ALTER TYPE contract_notice_kind ADD VALUE 'taken_back';

-- +goose Down
SELECT 1;
