-- +goose Up
-- #4320: a Practice's bank dispute of a Credit purchase. One row per Stripe
-- Dispute. A row whose payment is not (yet) a recorded purchase has no
-- Practice and no lot: the purchase webhook applies it if the purchase
-- arrives afterwards, and nothing else reads it.
CREATE TYPE credit_dispute_state AS ENUM ('open', 'won', 'lost');

CREATE TABLE credit_disputes (
    id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    stripe_dispute_id        text NOT NULL UNIQUE,
    stripe_payment_intent_id text NOT NULL,
    practice_id              uuid REFERENCES practices (id),
    lot_id                   uuid REFERENCES credit_ledger (id),
    amount_cents             bigint NOT NULL CHECK (amount_cents >= 0),
    state                    credit_dispute_state NOT NULL,
    opened_at                timestamptz NOT NULL,
    closed_at                timestamptz,
    CONSTRAINT credit_disputes_matched CHECK ((practice_id IS NULL) = (lot_id IS NULL)),
    CONSTRAINT credit_disputes_closed CHECK ((state = 'open') = (closed_at IS NULL))
);

CREATE INDEX credit_disputes_payment ON credit_disputes (stripe_payment_intent_id);
CREATE INDEX credit_disputes_practice ON credit_disputes (practice_id, opened_at);

GRANT SELECT, INSERT, UPDATE ON credit_disputes TO app_runtime;
ALTER TABLE credit_disputes ENABLE ROW LEVEL SECURITY;

CREATE POLICY credit_disputes_practice_visibility ON credit_disputes
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The platform webhook runs with no Staff session, and a dispute that
-- matches no purchase has no Practice to scope it by.
CREATE POLICY credit_disputes_stripe_webhook ON credit_disputes
    USING (current_setting('app.stripe_platform_webhook', true) = 'true');

-- Which Practice and lot a payment bought, for the webhook, which cannot
-- read credit_ledger until it knows the Practice.
-- +goose StatementBegin
CREATE FUNCTION credit_purchase_by_payment(p_payment_intent_id text)
RETURNS TABLE (practice_id uuid, lot_id uuid)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT l.practice_id, l.id FROM credit_ledger l
     WHERE l.origin = 'purchase' AND l.stripe_payment_intent_id = p_payment_intent_id
       AND current_setting('app.stripe_platform_webhook', true) = 'true'
     ORDER BY l.created_at, l.id
     LIMIT 1
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION credit_purchase_by_payment(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION credit_purchase_by_payment(text) TO app_runtime;

-- A dispute draws what is left of its lot, and a dispute that closes for
-- the Practice writes the same Credits back onto the same lot: a positive
-- row that names a lot, so the lot keeps its price, its purchase date and
-- so its refund window, and nothing reads it as a new purchase.
ALTER TABLE credit_ledger ADD COLUMN dispute_id uuid REFERENCES credit_disputes (id);

ALTER TABLE credit_ledger DROP CONSTRAINT credit_ledger_lot_or_draw;
ALTER TABLE credit_ledger ADD CONSTRAINT credit_ledger_lot_or_draw CHECK (
    (origin IN ('signup_bonus', 'founding_grant', 'purchase') AND quantity > 0
        AND drawn_lot_id IS NULL AND stripe_refund_id IS NULL)
    OR (origin IN ('consumption', 'refund') AND quantity < 0
        AND drawn_lot_id IS NOT NULL)
    OR (origin = 'forfeit' AND quantity < 0
        AND drawn_lot_id IS NOT NULL AND stripe_refund_id IS NULL)
    OR (origin = 'dispute' AND quantity < 0
        AND drawn_lot_id IS NOT NULL AND stripe_refund_id IS NULL)
    OR (origin = 'dispute_return' AND quantity > 0
        AND drawn_lot_id IS NOT NULL AND stripe_refund_id IS NULL)
) NOT VALID;
ALTER TABLE credit_ledger ADD CONSTRAINT credit_ledger_dispute_named CHECK (
    (dispute_id IS NOT NULL) = (origin IN ('dispute', 'dispute_return'))
);

-- 00176's credit_lots, restated: a lot is a positive row that names no
-- lot, and a purchase in an open or lost dispute is not refundable.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION credit_lots(p_practice_id uuid, p_at timestamptz)
RETURNS TABLE (
    id uuid, origin text, quantity integer, unit_price_cents integer, tax_cents integer,
    stripe_payment_intent_id text, created_at timestamptz,
    remaining bigint, refunded_count bigint, tax_refunded bigint,
    state credit_lot_state, refundable boolean
)
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT l.id, l.origin::text, l.quantity, l.unit_price_cents, l.tax_cents,
           l.stripe_payment_intent_id, l.created_at,
           d.remaining, d.refunded_count, d.tax_refunded,
           CASE WHEN d.remaining > 0 THEN 'open' ELSE 'drained' END::credit_lot_state,
           l.origin = 'purchase' AND d.remaining > 0
               AND p_at <= credit_lot_refund_closes_at(l.created_at)
               AND NOT EXISTS (
                   SELECT 1 FROM credit_disputes cd
                    WHERE cd.stripe_payment_intent_id = l.stripe_payment_intent_id
                      AND cd.state IN ('open', 'lost'))
      FROM credit_ledger l
     CROSS JOIN LATERAL (
          SELECT l.quantity + COALESCE(SUM(x.quantity), 0) AS remaining,
                 COALESCE(SUM(-x.quantity) FILTER (WHERE x.origin = 'refund'), 0) AS refunded_count,
                 COALESCE(SUM(-x.tax_cents) FILTER (WHERE x.origin = 'refund'), 0) AS tax_refunded
            FROM credit_ledger x
           WHERE x.drawn_lot_id = l.id
     ) d
     WHERE l.practice_id = p_practice_id AND l.quantity > 0 AND l.drawn_lot_id IS NULL
     ORDER BY l.created_at, l.id
$$;
-- +goose StatementEnd

-- 00176's trigger function, restated: the row named must be a lot, which a
-- returned row is not, and a return never fills a lot past what it held.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION credit_ledger_draw_within_lot() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_lot_practice uuid;
    v_lot_quantity integer;
    v_lot_drawn uuid;
    v_remaining bigint;
BEGIN
    SELECT l.practice_id, l.quantity, l.drawn_lot_id INTO v_lot_practice, v_lot_quantity, v_lot_drawn
      FROM credit_ledger l WHERE l.id = NEW.drawn_lot_id
       FOR NO KEY UPDATE;
    IF v_lot_practice IS DISTINCT FROM NEW.practice_id OR v_lot_quantity <= 0 OR v_lot_drawn IS NOT NULL THEN
        RAISE EXCEPTION 'credit_ledger_draw_within_lot: row % draws on %, which is not a lot at practice %',
            NEW.id, NEW.drawn_lot_id, NEW.practice_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'credit_ledger_draw_within_lot';
    END IF;
    SELECT c.remaining INTO v_remaining
      FROM credit_lots(NEW.practice_id, NEW.created_at) c WHERE c.id = NEW.drawn_lot_id;
    IF v_remaining < 0 OR v_remaining > v_lot_quantity THEN
        RAISE EXCEPTION 'credit_ledger_draw_within_lot: row % takes lot % to %', NEW.id, NEW.drawn_lot_id, v_remaining
            USING ERRCODE = 'check_violation', CONSTRAINT = 'credit_ledger_draw_within_lot';
    END IF;
    RETURN NULL;
END
$$;
-- +goose StatementEnd

-- 00262's read, restated: a Credit whose purchase the bank took back, or is
-- holding, brought in nothing.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ops_unit_cost_credits(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (credits_spent integer, granted_spent integer, revenue_cents bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT count(*)::integer,
           (count(*) FILTER (WHERE lot.origin IN ('signup_bonus', 'founding_grant')))::integer,
           COALESCE(sum(lot.unit_price_cents) FILTER (WHERE NOT EXISTS (
               SELECT 1 FROM credit_disputes cd
                WHERE cd.lot_id = lot.id AND cd.state IN ('open', 'lost'))), 0)::bigint
      FROM credit_ledger c
      JOIN credit_ledger lot ON lot.id = c.drawn_lot_id
      JOIN practices p ON p.id = c.practice_id
     WHERE c.origin = 'consumption'
       AND c.created_at >= p_start AND c.created_at < p_end
       AND NOT p.for_testing
$$;
-- +goose StatementEnd

-- The open disputes the Platform operator reads in ops.
-- +goose StatementBegin
CREATE FUNCTION ops_open_disputes()
RETURNS TABLE (practice_id uuid, practice_name text, amount_cents bigint, opened_at timestamptz, for_testing boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, d.amount_cents, d.opened_at, p.for_testing
      FROM credit_disputes d
      JOIN practices p ON p.id = d.practice_id
     WHERE d.state = 'open'
     ORDER BY d.opened_at, d.id
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_open_disputes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_open_disputes() TO ops_runtime;

-- The email to each Platform operator when a dispute opens (ADR-0010). A
-- row with no operator is a list with nobody on it, which the worker skips.
CREATE TYPE dispute_alert_outbox_status AS ENUM ('pending', 'sent', 'skipped', 'dead_lettered');

CREATE TABLE dispute_alert_outbox (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id         uuid NOT NULL REFERENCES credit_disputes (id),
    operator_id        uuid REFERENCES operators (id),
    status             dispute_alert_outbox_status NOT NULL DEFAULT 'pending',
    attempt_count      int NOT NULL DEFAULT 0,
    next_attempt_at    timestamptz NOT NULL DEFAULT now(),
    created_at         timestamptz NOT NULL DEFAULT now(),
    sent_at            timestamptz,
    last_error         text,
    skip_reason        outbox_skip_reason,
    skipped_at         timestamptz,
    dead_letter_reason outbox_dead_letter_reason,
    dead_lettered_at   timestamptz,
    CONSTRAINT dispute_alert_outbox_one_per_operator UNIQUE NULLS NOT DISTINCT (dispute_id, operator_id),
    CONSTRAINT dispute_alert_outbox_status_shape CHECK (
        (sent_at IS NOT NULL) = (status = 'sent')
        AND (skip_reason IS NOT NULL) = (status::text = 'skipped')
        AND (skipped_at IS NOT NULL) = (status::text = 'skipped')
    ),
    CONSTRAINT dispute_alert_outbox_dead_letter_reason_check
        CHECK ((status = 'dead_lettered') = (dead_letter_reason IS NOT NULL))
);

CREATE INDEX dispute_alert_outbox_claim ON dispute_alert_outbox (next_attempt_at) WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE ON dispute_alert_outbox TO app_runtime;

-- app_runtime holds no read of operators, so the list is reached only
-- through these two: one queues, one answers the worker.
-- +goose StatementBegin
CREATE FUNCTION queue_dispute_alert(p_dispute_id uuid, p_now timestamptz) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    INSERT INTO dispute_alert_outbox (dispute_id, operator_id, next_attempt_at, created_at)
    SELECT p_dispute_id, o.id, p_now, p_now
      FROM (VALUES (1)) one (n)
      LEFT JOIN operators o ON true
     WHERE current_setting('app.stripe_platform_webhook', true) = 'true'
    ON CONFLICT (dispute_id, operator_id) DO NOTHING
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION queue_dispute_alert(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION queue_dispute_alert(uuid, timestamptz) TO app_runtime;

-- +goose StatementBegin
CREATE FUNCTION dispute_alert(p_outbox_id uuid)
RETURNS TABLE (operator_email text, practice_name text, amount_cents bigint, opened_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT o.email, p.name, d.amount_cents, d.opened_at
      FROM dispute_alert_outbox x
      JOIN credit_disputes d ON d.id = x.dispute_id
      JOIN practices p ON p.id = d.practice_id
      JOIN operators o ON o.id = x.operator_id
     WHERE x.id = p_outbox_id
       AND current_setting('app.notification_worker_trusted', true) = 'true'
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION dispute_alert(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION dispute_alert(uuid) TO app_runtime;

-- ops_outbox_status (00271), restated in full with an arm for the new table.
DROP FUNCTION ops_outbox_status(timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_outbox_status(p_now timestamptz)
RETURNS TABLE (outbox text, pending integer, sent integer, skipped integer, dead_lettered integer,
               bounced integer, complained integer, oldest_due_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT s.outbox, s.pending::integer, s.sent::integer, s.skipped::integer, s.dead_lettered::integer,
           s.bounced::integer, s.complained::integer, s.oldest_due_at FROM (
        SELECT 'dispute_alert_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM dispute_alert_outbox
        UNION ALL
        SELECT 'consultation_request_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM consultation_request_outbox
        UNION ALL
        SELECT 'visit_request_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM visit_request_notice_outbox
        UNION ALL
        SELECT 'doula_pick_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM doula_pick_notice_outbox
        UNION ALL
        SELECT 'superbill_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM superbill_notice_outbox
        UNION ALL
        SELECT 'contract_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM contract_notice_outbox
        UNION ALL
        SELECT 'connect_nudge_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM connect_nudge_outbox
        UNION ALL
        SELECT 'coverage_gap_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM coverage_gap_outbox
        UNION ALL
        SELECT 'engagement_offer_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM engagement_offer_outbox
        UNION ALL
        SELECT 'engagement_request_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM engagement_request_outbox
        UNION ALL
        SELECT 'feedback_issue_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM feedback_issue_outbox
        UNION ALL
        SELECT 'legal_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM legal_notice_outbox
        UNION ALL
        SELECT 'invoice_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM invoice_notice_outbox
        UNION ALL
        SELECT 'low_credit_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM low_credit_outbox
        UNION ALL
        SELECT 'payment_received_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM payment_received_outbox
        UNION ALL
        SELECT 'payout_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM payout_outbox
        UNION ALL
        SELECT 'portal_address_change_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_address_change_outbox
        UNION ALL
        SELECT 'portal_invite_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               count(*) FILTER (WHERE status = 'bounced') AS bounced,
               count(*) FILTER (WHERE status = 'complained') AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_invite_outbox
        UNION ALL
        SELECT 'portal_magic_link_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_magic_link_outbox
        UNION ALL
        SELECT 'practice_deletion_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM practice_deletion_outbox
        UNION ALL
        SELECT 'session_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM session_notice_outbox
        UNION ALL
        SELECT 'site_build_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'dispatched') AS sent,
               0 AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(created_at) FILTER (WHERE status = 'pending' AND created_at <= p_now) AS oldest_due_at
          FROM site_build_outbox
        UNION ALL
        SELECT 'staff_email_change_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_email_change_outbox
        UNION ALL
        SELECT 'staff_invite_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_invite_outbox
        UNION ALL
        SELECT 'staff_mfa_recovery_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_mfa_recovery_outbox
        UNION ALL
        SELECT 'staff_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_notice_outbox
        UNION ALL
        SELECT 'staff_token_mail_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_token_mail_outbox
        UNION ALL
        SELECT 'welcome_credits_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM welcome_credits_outbox
        UNION ALL
        SELECT 'claim_submissions'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM claim_submissions
    ) s
     ORDER BY s.outbox
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_outbox_status(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_outbox_status(timestamptz) TO ops_runtime;

-- +goose Down
-- Not reversible by script: ops_outbox_status and the lot functions are
-- restated whole, and pre-launch there is nothing to roll back to.
-- +goose StatementBegin
DO $$
BEGIN
    RAISE EXCEPTION '20261223185227 is not reversible: restate 00176, 00262 and 00271 by hand';
END
$$;
-- +goose StatementEnd
