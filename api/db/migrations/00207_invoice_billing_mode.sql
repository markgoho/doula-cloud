-- +goose Up
-- #3423 (spec #3417): an Invoice records the billing mode it was raised
-- under. Until now the rail was inferred from the Stripe invoice id (NULL
-- meant by hand, 00095); every rule that asks how an Invoice was billed
-- reads this column instead, so a later change to the Practice's own
-- billing_mode leaves Invoices already raised payable as they were.
ALTER TABLE invoices ADD COLUMN billing_mode practice_billing_mode;

UPDATE invoices SET billing_mode = CASE WHEN stripe_invoice_id IS NULL THEN 'by_hand'::practice_billing_mode ELSE 'stripe'::practice_billing_mode END;

ALTER TABLE invoices ALTER COLUMN billing_mode SET NOT NULL;

-- Set at raising and never changed after. For every role, so a bug cannot
-- strand a Client mid-payment by moving an Invoice to the other mode.
-- +goose StatementBegin
CREATE FUNCTION invoices_billing_mode_set_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'an Invoice''s billing mode is set when it is raised and cannot be changed'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'invoices_billing_mode_set_once';
END
$$;
-- +goose StatementEnd

CREATE TRIGGER invoices_billing_mode_set_once
    BEFORE UPDATE OF billing_mode ON invoices
    FOR EACH ROW
    WHEN (NEW.billing_mode IS DISTINCT FROM OLD.billing_mode)
    EXECUTE FUNCTION invoices_billing_mode_set_once();

-- +goose Down
DROP TRIGGER invoices_billing_mode_set_once ON invoices;
DROP FUNCTION invoices_billing_mode_set_once();
ALTER TABLE invoices DROP COLUMN billing_mode;
