-- +goose Up
-- +goose StatementBegin
ALTER TABLE invoices ADD COLUMN payment_intent_attempt integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN invoices.payment_intent_attempt IS
    'How many of this Invoice''s PaymentIntents were canceled and forgotten (#3424). Part of the idempotency key of the next one, so a new PaymentIntent is made rather than the canceled one returned.';
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE invoices DROP COLUMN payment_intent_attempt;
-- +goose StatementEnd
