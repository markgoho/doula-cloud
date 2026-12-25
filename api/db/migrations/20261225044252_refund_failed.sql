-- +goose NO TRANSACTION
-- +goose Up
-- #1410: a card Refund that failed after Stripe created it. Stripe takes a
-- Refund as `pending` or `succeeded` and can report minutes or days later
-- that the money never reached the card (the account was closed, the bank
-- sent it back), or that the Practice canceled it from her Dashboard. Until
-- this migration the Refund row written at the start could only be believed.
--
-- The failure is a row of its own, never an edit: payments stays
-- append-only, and this is a new fact about an existing Refund the way a
-- reversal (#945) is a new fact about an existing Payment. It is its own
-- kind, not a reversal allowed to point at a Refund, because a reversal
-- means one thing at every reader -- the Client's money never arrived, the
-- Invoice is open again -- and a failed Refund means the opposite: the
-- Practice still holds the money, and the Invoice stays paid.
--
-- target_payment_id names the Refund. amount_cents is the Refund's own with
-- the sign turned around, so "how much of this Invoice is still covered"
-- stays one SUM over its rows (00115): a Refund and its failure sum to zero.
--
-- NO TRANSACTION because a value ALTER TYPE adds cannot be used in the
-- transaction that adds it (00115's precedent).
ALTER TYPE payment_kind ADD VALUE 'refund_failed';

ALTER TABLE payments DROP CONSTRAINT payments_target_payment_id_matches_kind;
ALTER TABLE payments ADD CONSTRAINT payments_target_payment_id_matches_kind CHECK (
    (kind IN ('reversal', 'refund', 'refund_failed') AND target_payment_id IS NOT NULL)
    OR (kind NOT IN ('reversal', 'refund', 'refund_failed') AND target_payment_id IS NULL)
);

ALTER TABLE payments DROP CONSTRAINT payments_method_matches_kind;
ALTER TABLE payments ADD CONSTRAINT payments_method_matches_kind CHECK (
    (kind = 'manual' AND method IS NOT NULL)
    OR (kind = 'stripe' AND method IS NULL)
    OR (kind = 'reversal' AND method IS NULL)
    OR (kind = 'refund_failed' AND method IS NULL)
    OR kind = 'refund'
);

-- A Refund fails once. This is also the lookup every reader of a Refund
-- makes to ask whether it failed (paymentstanding.IsRefundExpr), and the
-- backstop for the webhook: Stripe sends both refund.failed and
-- refund.updated for one failure.
CREATE UNIQUE INDEX payments_one_failure_per_refund ON payments (target_payment_id)
    WHERE kind = 'refund_failed';

-- 00175's guard, with the new kind and with a failed Refund no longer
-- counted as money returned. The other rules and their names are as they
-- were:
--
--   payments_failure_of_a_card_refund  A failure points at a Refund on the
--     same Invoice that Stripe made (it carries Stripe's reference), for
--     exactly that Refund's amount. A Refund recorded by hand has no Stripe
--     to report on it.
--   payments_refunds_within_payment  Now sums the Refunds that did not
--     fail, so what came back to the Practice can be refunded again.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION payments_standing_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
DECLARE
    target payments%ROWTYPE;
    refunded bigint;
BEGIN
    IF NEW.kind IN ('manual', 'stripe') THEN
        IF EXISTS (
            SELECT 1 FROM payments p
             WHERE p.invoice_id = NEW.invoice_id AND p.kind IN ('manual', 'stripe')
               AND NOT EXISTS (SELECT 1 FROM payments pt WHERE pt.target_payment_id = p.id AND pt.kind = 'reversal')
        ) THEN
            RAISE EXCEPTION 'a Payment already stands on invoice %', NEW.invoice_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_one_standing_payment_per_invoice';
        END IF;
        RETURN NEW;
    END IF;

    SELECT * INTO target FROM payments WHERE id = NEW.target_payment_id FOR UPDATE;

    IF NEW.kind = 'refund_failed' THEN
        IF NOT FOUND OR target.kind <> 'refund' OR target.invoice_id <> NEW.invoice_id
            OR target.stripe_payment_reference IS NULL OR NEW.amount_cents <> -target.amount_cents THEN
            RAISE EXCEPTION 'a refund_failed must point at a card Refund on its own invoice, for its amount'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_failure_of_a_card_refund';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT FOUND OR target.kind NOT IN ('manual', 'stripe') OR target.invoice_id <> NEW.invoice_id THEN
        RAISE EXCEPTION 'a % must point at a Payment on its own invoice', NEW.kind
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_target_is_a_payment_on_its_invoice';
    END IF;
    IF EXISTS (SELECT 1 FROM payments pt WHERE pt.target_payment_id = target.id AND pt.kind = 'reversal') THEN
        RAISE EXCEPTION 'payment % was reversed', target.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_target_stands';
    END IF;
    SELECT COALESCE(-SUM(pt.amount_cents), 0) INTO refunded
      FROM payments pt WHERE pt.target_payment_id = target.id AND pt.kind = 'refund'
       AND NOT EXISTS (SELECT 1 FROM payments pf WHERE pf.target_payment_id = pt.id AND pf.kind = 'refund_failed');

    IF NEW.kind = 'reversal' THEN
        IF target.kind <> 'manual' THEN
            RAISE EXCEPTION 'payment % is a % payment, and only a manual one is reversed', target.id, target.kind
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_reversal_of_a_manual_payment';
        END IF;
        IF refunded > 0 THEN
            RAISE EXCEPTION 'payment % has money returned against it', target.id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_reversal_of_an_unrefunded_payment';
        END IF;
    ELSIF refunded - NEW.amount_cents > target.amount_cents THEN
        RAISE EXCEPTION 'refunds against payment % would exceed it', target.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_refunds_within_payment';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION payments_standing_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
DECLARE
    target payments%ROWTYPE;
    refunded bigint;
BEGIN
    IF NEW.kind IN ('manual', 'stripe') THEN
        IF EXISTS (
            SELECT 1 FROM payments p
             WHERE p.invoice_id = NEW.invoice_id AND p.kind IN ('manual', 'stripe')
               AND NOT EXISTS (SELECT 1 FROM payments pt WHERE pt.target_payment_id = p.id AND pt.kind = 'reversal')
        ) THEN
            RAISE EXCEPTION 'a Payment already stands on invoice %', NEW.invoice_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_one_standing_payment_per_invoice';
        END IF;
        RETURN NEW;
    END IF;

    SELECT * INTO target FROM payments WHERE id = NEW.target_payment_id FOR UPDATE;
    IF NOT FOUND OR target.kind NOT IN ('manual', 'stripe') OR target.invoice_id <> NEW.invoice_id THEN
        RAISE EXCEPTION 'a % must point at a Payment on its own invoice', NEW.kind
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_target_is_a_payment_on_its_invoice';
    END IF;
    IF EXISTS (SELECT 1 FROM payments pt WHERE pt.target_payment_id = target.id AND pt.kind = 'reversal') THEN
        RAISE EXCEPTION 'payment % was reversed', target.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_target_stands';
    END IF;
    SELECT COALESCE(-SUM(pt.amount_cents), 0) INTO refunded
      FROM payments pt WHERE pt.target_payment_id = target.id AND pt.kind = 'refund';

    IF NEW.kind = 'reversal' THEN
        IF target.kind <> 'manual' THEN
            RAISE EXCEPTION 'payment % is a % payment, and only a manual one is reversed', target.id, target.kind
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_reversal_of_a_manual_payment';
        END IF;
        IF refunded > 0 THEN
            RAISE EXCEPTION 'payment % has money returned against it', target.id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_reversal_of_an_unrefunded_payment';
        END IF;
    ELSIF refunded - NEW.amount_cents > target.amount_cents THEN
        RAISE EXCEPTION 'refunds against payment % would exceed it', target.id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_refunds_within_payment';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
DROP INDEX payments_one_failure_per_refund;
ALTER TABLE payments DROP CONSTRAINT payments_method_matches_kind;
ALTER TABLE payments ADD CONSTRAINT payments_method_matches_kind CHECK (
    (kind = 'manual' AND method IS NOT NULL)
    OR (kind = 'stripe' AND method IS NULL)
    OR (kind = 'reversal' AND method IS NULL)
    OR kind = 'refund'
);
ALTER TABLE payments DROP CONSTRAINT payments_target_payment_id_matches_kind;
ALTER TABLE payments ADD CONSTRAINT payments_target_payment_id_matches_kind CHECK (
    (kind IN ('reversal', 'refund') AND target_payment_id IS NOT NULL)
    OR (kind NOT IN ('reversal', 'refund') AND target_payment_id IS NULL)
);
-- Postgres has no DROP VALUE; a spare enum member is inert (00115's Down).
SELECT 1;
