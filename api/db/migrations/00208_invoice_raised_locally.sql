-- +goose Up
-- #3424 (spec #3417, ADR-0076): an Invoice is raised and held in
-- DoulaCloud, in either billing mode, and a card payment is a PaymentIntent
-- on the Practice's connected account. No Stripe Invoice exists, so the
-- columns that named one go, the draft stage Stripe's create-then-finalize
-- needed goes, and the Invoice stores the id of its one PaymentIntent.
UPDATE invoices SET status = 'void' WHERE status = 'draft';

-- The two Client-tier policies name 'draft', and a policy blocks the type
-- change below. Recreated without it: every stage is now one a Client sees.
DROP POLICY payments_client_visibility ON payments;
DROP POLICY invoices_client_visibility ON invoices;

ALTER TABLE invoices DROP CONSTRAINT invoices_draft_only_on_stripe;
ALTER TABLE invoices DROP CONSTRAINT invoices_processing_only_on_stripe;

-- Whatever compares the column to a literal is rebuilt against the new
-- type: Postgres keeps the old type's operator in each, and the type change
-- cannot convert them.
ALTER TABLE invoices DROP CONSTRAINT invoices_paid_at_only_while_paid;
ALTER TABLE invoices DROP CONSTRAINT invoices_processing_only_while_open;
DROP INDEX invoices_practice_due_open_idx;
DROP INDEX invoices_practice_open_due_idx;

-- Postgres has no ALTER TYPE ... DROP VALUE, so the enum is rebuilt
-- (00075's pattern).
ALTER TABLE invoices ALTER COLUMN status DROP DEFAULT;
ALTER TYPE invoice_status RENAME TO invoice_status_old;
CREATE TYPE invoice_status AS ENUM ('open', 'paid', 'uncollectible', 'void');
ALTER TABLE invoices
    ALTER COLUMN status TYPE invoice_status USING status::text::invoice_status;
ALTER TABLE invoices ALTER COLUMN status SET DEFAULT 'open';
DROP TYPE invoice_status_old;

ALTER TABLE invoices ADD CONSTRAINT invoices_paid_at_only_while_paid
    CHECK ((status = 'paid') = (paid_at IS NOT NULL)) NOT VALID;
ALTER TABLE invoices ADD CONSTRAINT invoices_processing_only_while_open
    CHECK (payment_processing_since IS NULL OR status = 'open') NOT VALID;
CREATE INDEX invoices_practice_due_open_idx ON invoices (practice_id, due_at)
    WHERE status = 'open';
CREATE INDEX invoices_practice_open_due_idx ON invoices (practice_id, due_at, id)
    WHERE status = 'open';

CREATE POLICY invoices_client_visibility ON invoices
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM contracts c
            JOIN engagements e ON e.id = c.engagement_id
            WHERE c.id = invoices.contract_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY payments_client_visibility ON payments
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM invoices i
            JOIN contracts c ON c.id = i.contract_id
            JOIN engagements e ON e.id = c.engagement_id
            WHERE i.id = payments.invoice_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

-- The Invoice's one PaymentIntent, created the first time the Client opens
-- the pay screen and reused on every later visit. Only a by-card Invoice
-- has one, and no two Invoices share one.
ALTER TABLE invoices ADD COLUMN stripe_payment_intent_id text;
CREATE UNIQUE INDEX invoices_stripe_payment_intent_unique ON invoices (stripe_payment_intent_id)
    WHERE stripe_payment_intent_id IS NOT NULL;
ALTER TABLE invoices ADD CONSTRAINT invoices_payment_intent_only_on_stripe
    CHECK (stripe_payment_intent_id IS NULL OR billing_mode = 'stripe') NOT VALID;

-- Only a by-card Invoice carries a payment on its way (00167's rule, now
-- read off billing_mode rather than the Stripe invoice id).
ALTER TABLE invoices ADD CONSTRAINT invoices_processing_only_on_stripe
    CHECK (payment_processing_since IS NULL OR billing_mode = 'stripe') NOT VALID;

ALTER TABLE invoices DROP COLUMN stripe_invoice_id;
ALTER TABLE invoices DROP COLUMN stripe_customer_id;

-- A Client's session reads her Invoices and writes none, and an UPDATE
-- policy cannot narrow itself to one column. So the one write her pay screen
-- makes, storing the PaymentIntent it created, is this function and nothing
-- wider: it sets stripe_payment_intent_id on an open, by-card Invoice of an
-- Engagement the calling Client holds, only while it has none, and returns
-- the id the Invoice holds afterward (NULL when it was not hers or not
-- payable).
-- +goose StatementBegin
CREATE FUNCTION invoice_attach_payment_intent(p_invoice_id uuid, p_payment_intent_id text)
RETURNS text
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH attached AS (
        UPDATE invoices i
           SET stripe_payment_intent_id = p_payment_intent_id
         WHERE i.id = p_invoice_id
           AND i.stripe_payment_intent_id IS NULL
           AND i.billing_mode = 'stripe'
           AND i.status = 'open'
           AND EXISTS (
               SELECT 1 FROM contracts c
                 JOIN engagements e ON e.id = c.engagement_id
                WHERE c.id = i.contract_id
                  AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
           )
        RETURNING i.stripe_payment_intent_id
    )
    SELECT stripe_payment_intent_id FROM attached
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION invoice_attach_payment_intent(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION invoice_attach_payment_intent(uuid, text) TO app_runtime;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION practice_has_unsettled_invoices(p_practice_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM invoices i
          JOIN contracts ct ON ct.id = i.contract_id
          JOIN engagements e ON e.id = ct.engagement_id
         WHERE e.practice_id = p_practice_id AND i.status = 'open'
    )
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION invoice_attach_payment_intent(uuid, text);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION practice_has_unsettled_invoices(p_practice_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM invoices i
          JOIN contracts ct ON ct.id = i.contract_id
          JOIN engagements e ON e.id = ct.engagement_id
         WHERE e.practice_id = p_practice_id AND i.status IN ('draft', 'open')
    )
$$;
-- +goose StatementEnd

ALTER TABLE invoices ADD COLUMN stripe_customer_id text;
CREATE INDEX invoices_stripe_customer ON invoices (stripe_customer_id)
    WHERE stripe_customer_id IS NOT NULL;
ALTER TABLE invoices ADD COLUMN stripe_invoice_id text UNIQUE;

ALTER TABLE invoices DROP CONSTRAINT invoices_processing_only_on_stripe;
ALTER TABLE invoices DROP CONSTRAINT invoices_payment_intent_only_on_stripe;
DROP INDEX invoices_stripe_payment_intent_unique;
ALTER TABLE invoices DROP COLUMN stripe_payment_intent_id;

DROP POLICY payments_client_visibility ON payments;
DROP POLICY invoices_client_visibility ON invoices;

ALTER TABLE invoices DROP CONSTRAINT invoices_paid_at_only_while_paid;
ALTER TABLE invoices DROP CONSTRAINT invoices_processing_only_while_open;
DROP INDEX invoices_practice_due_open_idx;
DROP INDEX invoices_practice_open_due_idx;
ALTER TABLE invoices ALTER COLUMN status DROP DEFAULT;
ALTER TYPE invoice_status RENAME TO invoice_status_new;
CREATE TYPE invoice_status AS ENUM ('draft', 'open', 'paid', 'uncollectible', 'void');
ALTER TABLE invoices
    ALTER COLUMN status TYPE invoice_status USING status::text::invoice_status;
ALTER TABLE invoices ALTER COLUMN status SET DEFAULT 'draft';
DROP TYPE invoice_status_new;

ALTER TABLE invoices ADD CONSTRAINT invoices_paid_at_only_while_paid
    CHECK ((status = 'paid') = (paid_at IS NOT NULL)) NOT VALID;
ALTER TABLE invoices ADD CONSTRAINT invoices_processing_only_while_open
    CHECK (payment_processing_since IS NULL OR status = 'open') NOT VALID;
CREATE INDEX invoices_practice_due_open_idx ON invoices (practice_id, due_at)
    WHERE status = 'open';
CREATE INDEX invoices_practice_open_due_idx ON invoices (practice_id, due_at, id)
    WHERE status = 'open';

ALTER TABLE invoices ADD CONSTRAINT invoices_processing_only_on_stripe
    CHECK (payment_processing_since IS NULL OR stripe_invoice_id IS NOT NULL) NOT VALID;
ALTER TABLE invoices ADD CONSTRAINT invoices_draft_only_on_stripe
    CHECK (status <> 'draft' OR stripe_invoice_id IS NOT NULL) NOT VALID;

CREATE POLICY invoices_client_visibility ON invoices
    FOR SELECT
    USING (
        status <> 'draft'
        AND EXISTS (
            SELECT 1 FROM contracts c
            JOIN engagements e ON e.id = c.engagement_id
            WHERE c.id = invoices.contract_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY payments_client_visibility ON payments
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM invoices i
            JOIN contracts c ON c.id = i.contract_id
            JOIN engagements e ON e.id = c.engagement_id
            WHERE i.id = payments.invoice_id
              AND i.status <> 'draft'
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );
