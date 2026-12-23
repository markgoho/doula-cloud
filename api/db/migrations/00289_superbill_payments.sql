-- +goose Up
-- #3980: a Superbill prints each Payment behind its amount paid.
--
-- payments.stripe_method is what Stripe says a card-form payment was made
-- with, stored when it is recorded. The two values are the two ADR-0076
-- allows. NULL is "Stripe named neither", and every row from before this
-- migration. Only the type is kept: no digits, no bank.
CREATE TYPE stripe_payment_method AS ENUM ('card', 'us_bank_account');

ALTER TABLE payments
    ADD COLUMN stripe_method stripe_payment_method,
    ADD CONSTRAINT payments_stripe_method_on_stripe_only CHECK (stripe_method IS NULL OR kind = 'stripe');

-- The Payments and Refunds that stood when a Superbill was issued, copied in
-- the issuing transaction and never read live. paid_on is the Practice's
-- calendar day. 'online' is a Payment through the pay page whose method
-- Stripe did not name. A Refund carries no method.
CREATE TYPE superbill_payment_kind AS ENUM ('payment', 'refund');

CREATE TYPE superbill_payment_method AS ENUM ('check', 'bank_transfer', 'cash', 'other', 'card', 'bank_debit', 'online');

CREATE TABLE superbill_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    superbill_id uuid NOT NULL REFERENCES superbills (id) ON DELETE CASCADE,
    position integer NOT NULL,
    payment_id uuid NOT NULL REFERENCES payments (id),
    kind superbill_payment_kind NOT NULL,
    paid_on date NOT NULL,
    method superbill_payment_method,
    amount_cents bigint NOT NULL,
    CONSTRAINT superbill_payments_one_per_position UNIQUE (superbill_id, position),
    CONSTRAINT superbill_payments_method_on_a_payment CHECK ((kind = 'payment') = (method IS NOT NULL)),
    CONSTRAINT superbill_payments_sign_matches_kind CHECK (CASE kind WHEN 'payment' THEN amount_cents > 0 ELSE amount_cents < 0 END)
);

GRANT SELECT, INSERT ON superbill_payments TO app_runtime;

ALTER TABLE superbill_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY superbill_payments_practice_visibility ON superbill_payments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

CREATE POLICY superbill_payments_client_visibility ON superbill_payments FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM superbills s
            JOIN engagements e ON e.id = s.engagement_id
            WHERE s.id = superbill_payments.superbill_id
              AND s.status = 'issued'
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

-- As 00201 does for a line. Issuing writes these rows while the Superbill is
-- still a draft, so nothing may add, change or remove one after. A draft that
-- is deleted takes its rows with it, and by then the parent is gone.
-- +goose StatementBegin
CREATE FUNCTION superbill_payments_frozen_once_issued() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    parent superbill_status;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'a Payment on a Superbill is immutable';
    END IF;
    IF TG_OP = 'INSERT' THEN
        SELECT status INTO parent FROM superbills WHERE id = NEW.superbill_id;
        IF parent IS DISTINCT FROM 'draft' THEN
            RAISE EXCEPTION 'a Payment cannot be added to a Superbill that is not a draft';
        END IF;
        RETURN NEW;
    END IF;
    SELECT status INTO parent FROM superbills WHERE id = OLD.superbill_id;
    IF parent IS NOT NULL AND parent <> 'draft' THEN
        RAISE EXCEPTION 'a Payment cannot be removed from a Superbill that is not a draft';
    END IF;
    RETURN OLD;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER superbill_payments_frozen_once_issued
    BEFORE INSERT OR UPDATE OR DELETE ON superbill_payments
    FOR EACH ROW EXECUTE FUNCTION superbill_payments_frozen_once_issued();

-- +goose Down
DROP TABLE superbill_payments;

DROP FUNCTION superbill_payments_frozen_once_issued();

DROP TYPE superbill_payment_method;

DROP TYPE superbill_payment_kind;

ALTER TABLE payments DROP CONSTRAINT payments_stripe_method_on_stripe_only, DROP COLUMN stripe_method;

DROP TYPE stripe_payment_method;
