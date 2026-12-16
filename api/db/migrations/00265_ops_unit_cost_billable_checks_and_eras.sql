-- +goose Up
-- #3583: the Stedi count of ops_unit_cost_practices counts what Stedi bills.
--
-- An eligibility check is counted unless it never reached a billable answer:
-- details_missing and not_configured never called Stedi, and unavailable is a
-- 4xx or 5xx from Stedi, or a payer answer that was only AAA 42, 79 or 80
-- (the engagement package stores both as unavailable). A timeout stays
-- counted, since Stedi may have processed the request. A mismatch or a
-- refusal by the payer is a billed answer. The row stores no test-mode flag,
-- so a test-mode call counts like any other.
--
-- An ERA is a claim_payments row received in the month: one per claim on an
-- 835, which is what Stedi bills. era_count is the new last column.
DROP FUNCTION ops_unit_cost_practices(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_unit_cost_practices(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (practice_id uuid, name text, for_testing boolean, credits_spent integer,
               eligibility_checks integer, claim_submissions integer, emails_sent integer,
               stripe_fee_cents bigint, stripe_fee_estimated_credits integer, era_count integer)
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
           AND NOT (e.outcome = 'failed' AND COALESCE(e.reason, '') IN ('details_missing', 'not_configured', 'unavailable'))
         GROUP BY e.practice_id
    ), claims AS (
        SELECT s.practice_id, count(*) AS n
          FROM claim_submissions s
         WHERE s.status = 'sent' AND s.sent_at >= p_start AND s.sent_at < p_end
         GROUP BY s.practice_id
    ), eras AS (
        SELECT p.practice_id, count(*) AS n
          FROM claim_payments p
         WHERE p.received_at >= p_start AND p.received_at < p_end
         GROUP BY p.practice_id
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
           round(COALESCE(spent.fee, 0))::bigint, COALESCE(spent.estimated_credits, 0)::integer,
           COALESCE(eras.n, 0)::integer
      FROM practices p
      LEFT JOIN spent ON spent.practice_id = p.id
      LEFT JOIN checks ON checks.practice_id = p.id
      LEFT JOIN claims ON claims.practice_id = p.id
      LEFT JOIN eras ON eras.practice_id = p.id
      LEFT JOIN mail ON mail.practice_id = p.id
     WHERE spent.practice_id IS NOT NULL OR checks.practice_id IS NOT NULL
        OR claims.practice_id IS NOT NULL OR eras.practice_id IS NOT NULL OR mail.practice_id IS NOT NULL
     ORDER BY p.for_testing, lower(p.name), p.id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_unit_cost_practices(timestamptz, timestamptz) TO ops_runtime;

-- +goose Down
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
