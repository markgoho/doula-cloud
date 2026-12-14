-- +goose Up
-- A by-hand Payment on a by-card Invoice cancels its PaymentIntent, and a
-- reversal puts the Invoice back to open (#3417). The Client's pay screen
-- then finds the canceled PaymentIntent and must forget it and make a new
-- one, and a Client has no UPDATE policy on invoices, so the one write this
-- takes is this function and nothing wider (00208's invoice_attach_payment_intent
-- is its twin): it clears the PaymentIntent the open, by-card Invoice of an
-- Engagement the calling Client holds stores, only while it still stores
-- p_payment_intent_id, adds one to payment_intent_attempt, and returns the
-- attempt afterward (NULL when it was not hers, not payable or holds another).
-- +goose StatementBegin
CREATE FUNCTION invoice_forget_payment_intent(p_invoice_id uuid, p_payment_intent_id text)
RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH forgotten AS (
        UPDATE invoices i
           SET stripe_payment_intent_id = NULL,
               payment_intent_attempt = i.payment_intent_attempt + 1
         WHERE i.id = p_invoice_id
           AND i.stripe_payment_intent_id = p_payment_intent_id
           AND i.billing_mode = 'stripe'
           AND i.status = 'open'
           AND EXISTS (
               SELECT 1 FROM contracts c
                 JOIN engagements e ON e.id = c.engagement_id
                WHERE c.id = i.contract_id
                  AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
           )
        RETURNING i.payment_intent_attempt
    )
    SELECT payment_intent_attempt FROM forgotten
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION invoice_forget_payment_intent(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION invoice_forget_payment_intent(uuid, text) TO app_runtime;

-- +goose Down
DROP FUNCTION invoice_forget_payment_intent(uuid, text);
