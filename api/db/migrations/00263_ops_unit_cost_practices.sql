-- +goose Up
-- #3534, #3530: what each Practice used in a month that costs money per use
-- (clearinghouse calls, emails) and the Stripe fee on the Credits it spent.
-- It reads no clients. A Practice for testing is listed and marked, and the
-- caller leaves it out of totals.

-- An eligibility check that failed before any call was made (details_missing,
-- not_configured) did not reach the clearinghouse and is not counted. Email
-- counts the sent rows of each outbox that carries practice_id itself.
-- The Stripe fee of a Credit is 2.9% + 30 cents of its purchased lot's
-- charge (price x quantity + tax) shared across that lot's Credits, and
-- nothing for a granted lot.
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

-- +goose Down
DROP FUNCTION ops_unit_cost_practices(timestamptz, timestamptz);
