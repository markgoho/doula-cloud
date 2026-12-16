-- +goose Up
-- #3543, #3544: the Stripe fee a Credit purchase was actually charged, and
-- the emails that reach a Practice by a join.
--
-- A purchase lot carries the fee Stripe's balance transaction reported, or
-- null when that read failed; a granted lot has none. The fee of a Credit is
-- its lot's fee shared across the lot's Credits, and where the lot has no
-- stored fee, 2.9% + 30 cents of the lot's charge (price x quantity + tax)
-- shared the same way. stripe_fee_estimated_credits counts the spent Credits
-- that took the estimate.
--
-- Email counts the sent rows of the outboxes that carry practice_id, and of
-- four that reach one through a join: the Engagement of an Offer, the
-- request of an Engagement request or consultation request (one row per
-- Staff recipient), and the invitation of a Staff invite. The portal invite
-- is left out, since its only path to a Practice runs through clients, and
-- the feedback outbox opens an issue and sends no email. The outboxes that
-- send to every Owner or Admin from one row record no recipient count, so
-- they count once. It reads no clients.
ALTER TABLE credit_ledger
    ADD COLUMN stripe_fee_cents integer,
    ADD CONSTRAINT credit_ledger_fee_on_purchase CHECK (
        stripe_fee_cents IS NULL OR (origin = 'purchase' AND stripe_fee_cents >= 0)
    );

DROP FUNCTION ops_unit_cost_practices(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_unit_cost_practices(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (practice_id uuid, name text, for_testing boolean, credits_spent integer,
               eligibility_checks integer, claim_submissions integer, emails_sent integer,
               stripe_fee_cents bigint, stripe_fee_estimated_credits integer)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    WITH spent AS (
        SELECT c.practice_id,
               count(*) AS credits,
               count(*) FILTER (WHERE lot.origin = 'purchase' AND lot.stripe_fee_cents IS NULL) AS estimated_credits,
               COALESCE(sum(CASE WHEN lot.origin <> 'purchase' THEN 0
                                 WHEN lot.stripe_fee_cents IS NOT NULL
                                 THEN lot.stripe_fee_cents::numeric / lot.quantity
                                 ELSE (29 * (lot.unit_price_cents::numeric * lot.quantity + lot.tax_cents) + 30000)
                                      / (1000 * lot.quantity) END), 0) AS fee
          FROM credit_ledger c
          JOIN credit_ledger lot ON lot.id = c.drawn_lot_id
         WHERE c.origin = 'consumption'
           AND c.created_at >= p_start AND c.created_at < p_end
         GROUP BY c.practice_id
    ), checks AS (
        SELECT e.practice_id, count(*) AS n
          FROM eligibility_checks e
         WHERE e.checked_at >= p_start AND e.checked_at < p_end
           AND NOT (e.outcome = 'failed' AND COALESCE(e.reason, '') IN ('details_missing', 'not_configured'))
         GROUP BY e.practice_id
    ), claims AS (
        SELECT s.practice_id, count(*) AS n
          FROM claim_submissions s
         WHERE s.status = 'sent' AND s.sent_at >= p_start AND s.sent_at < p_end
         GROUP BY s.practice_id
    ), mail AS (
        SELECT m.practice_id, count(*) AS n FROM (
            SELECT practice_id, sent_at FROM connect_nudge_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM contract_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM coverage_gap_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM invoice_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM legal_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM low_credit_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM payment_received_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM payout_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM practice_deletion_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM staff_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM superbill_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM welcome_credits_outbox WHERE status = 'sent'
            UNION ALL SELECT e.practice_id, o.sent_at
                        FROM engagement_offer_outbox o
                        JOIN engagement_offers f ON f.id = o.offer_id
                        JOIN engagements e ON e.id = f.engagement_id
                       WHERE o.status = 'sent'
            UNION ALL SELECT r.practice_id, o.sent_at
                        FROM engagement_request_outbox o
                        JOIN engagement_requests r ON r.id = o.request_id
                       WHERE o.status = 'sent'
            UNION ALL SELECT r.practice_id, o.sent_at
                        FROM consultation_request_outbox o
                        JOIN consultation_requests r ON r.id = o.request_id
                       WHERE o.status = 'sent'
            UNION ALL SELECT i.practice_id, o.sent_at
                        FROM staff_invite_outbox o
                        JOIN practice_invitations i ON i.id = o.invitation_id
                       WHERE o.status = 'sent'
        ) m
         WHERE m.sent_at >= p_start AND m.sent_at < p_end
         GROUP BY m.practice_id
    )
    SELECT p.id, p.name, p.for_testing,
           COALESCE(spent.credits, 0)::integer, COALESCE(checks.n, 0)::integer,
           COALESCE(claims.n, 0)::integer, COALESCE(mail.n, 0)::integer,
           round(COALESCE(spent.fee, 0))::bigint, COALESCE(spent.estimated_credits, 0)::integer
      FROM practices p
      LEFT JOIN spent ON spent.practice_id = p.id
      LEFT JOIN checks ON checks.practice_id = p.id
      LEFT JOIN claims ON claims.practice_id = p.id
      LEFT JOIN mail ON mail.practice_id = p.id
     WHERE spent.practice_id IS NOT NULL OR checks.practice_id IS NOT NULL
        OR claims.practice_id IS NOT NULL OR mail.practice_id IS NOT NULL
     ORDER BY p.for_testing, lower(p.name), p.id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) TO ops_runtime;

-- The sent emails with no Practice to charge: sign-in links, address
-- changes, new sign-in notices and Staff account mail.
-- +goose StatementBegin
CREATE FUNCTION ops_unit_cost_platform_mail(p_start timestamptz, p_end timestamptz)
RETURNS integer
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT count(*)::integer FROM (
        SELECT sent_at FROM portal_magic_link_outbox WHERE status = 'sent'
        UNION ALL SELECT sent_at FROM portal_address_change_outbox WHERE status = 'sent'
        UNION ALL SELECT sent_at FROM session_notice_outbox WHERE status = 'sent'
        UNION ALL SELECT sent_at FROM staff_token_mail_outbox WHERE status = 'sent'
        UNION ALL SELECT sent_at FROM staff_email_change_outbox WHERE status = 'sent'
        UNION ALL SELECT sent_at FROM staff_mfa_recovery_outbox WHERE status = 'sent'
    ) m
     WHERE m.sent_at >= p_start AND m.sent_at < p_end
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_unit_cost_platform_mail(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_unit_cost_platform_mail(timestamptz, timestamptz) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_unit_cost_platform_mail(timestamptz, timestamptz);
DROP FUNCTION ops_unit_cost_practices(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_unit_cost_practices(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (practice_id uuid, name text, for_testing boolean, credits_spent integer,
               eligibility_checks integer, claim_submissions integer, emails_sent integer,
               stripe_fee_cents bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    WITH spent AS (
        SELECT c.practice_id,
               count(*) AS credits,
               COALESCE(sum(CASE WHEN lot.origin = 'purchase'
                                 THEN (29 * (lot.unit_price_cents::numeric * lot.quantity + lot.tax_cents) + 30000)
                                      / (1000 * lot.quantity)
                                 ELSE 0 END), 0) AS fee
          FROM credit_ledger c
          JOIN credit_ledger lot ON lot.id = c.drawn_lot_id
         WHERE c.origin = 'consumption'
           AND c.created_at >= p_start AND c.created_at < p_end
         GROUP BY c.practice_id
    ), checks AS (
        SELECT e.practice_id, count(*) AS n
          FROM eligibility_checks e
         WHERE e.checked_at >= p_start AND e.checked_at < p_end
           AND NOT (e.outcome = 'failed' AND COALESCE(e.reason, '') IN ('details_missing', 'not_configured'))
         GROUP BY e.practice_id
    ), claims AS (
        SELECT s.practice_id, count(*) AS n
          FROM claim_submissions s
         WHERE s.status = 'sent' AND s.sent_at >= p_start AND s.sent_at < p_end
         GROUP BY s.practice_id
    ), mail AS (
        SELECT m.practice_id, count(*) AS n FROM (
            SELECT practice_id, sent_at FROM connect_nudge_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM contract_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM coverage_gap_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM invoice_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM legal_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM low_credit_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM payment_received_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM payout_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM practice_deletion_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM staff_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM superbill_notice_outbox WHERE status = 'sent'
            UNION ALL SELECT practice_id, sent_at FROM welcome_credits_outbox WHERE status = 'sent'
        ) m
         WHERE m.sent_at >= p_start AND m.sent_at < p_end
         GROUP BY m.practice_id
    )
    SELECT p.id, p.name, p.for_testing,
           COALESCE(spent.credits, 0)::integer, COALESCE(checks.n, 0)::integer,
           COALESCE(claims.n, 0)::integer, COALESCE(mail.n, 0)::integer,
           round(COALESCE(spent.fee, 0))::bigint
      FROM practices p
      LEFT JOIN spent ON spent.practice_id = p.id
      LEFT JOIN checks ON checks.practice_id = p.id
      LEFT JOIN claims ON claims.practice_id = p.id
      LEFT JOIN mail ON mail.practice_id = p.id
     WHERE spent.practice_id IS NOT NULL OR checks.practice_id IS NOT NULL
        OR claims.practice_id IS NOT NULL OR mail.practice_id IS NOT NULL
     ORDER BY p.for_testing, lower(p.name), p.id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) TO ops_runtime;

ALTER TABLE credit_ledger
    DROP CONSTRAINT credit_ledger_fee_on_purchase,
    DROP COLUMN stripe_fee_cents;
