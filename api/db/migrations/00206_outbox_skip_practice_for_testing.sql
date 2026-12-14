-- +goose Up
-- A test Practice's deletion mails no day-23 reminder (#3434): its Owners'
-- addresses can be made up, and a bounce counts against the sending domain.
-- The label is the reason the reminder row is skipped. Postgres refuses to
-- use a new label in the transaction that adds it, and nothing here does.
ALTER TYPE outbox_skip_reason ADD VALUE 'practice_for_testing';

-- +goose Down
-- The 'practice_for_testing' label stays: Postgres has no ALTER TYPE ... DROP
-- VALUE, and an unused label does no harm.
SELECT 1;
