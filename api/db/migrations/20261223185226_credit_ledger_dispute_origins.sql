-- +goose Up
-- #4320: the two ledger origins a disputed purchase writes. In a file of
-- their own, as 00087 is, because a value added by ALTER TYPE cannot be
-- used in the transaction that adds it.
ALTER TYPE credit_ledger_origin ADD VALUE 'dispute';
ALTER TYPE credit_ledger_origin ADD VALUE 'dispute_return';

-- +goose Down
-- Postgres has no ALTER TYPE ... DROP VALUE.
SELECT 1;
