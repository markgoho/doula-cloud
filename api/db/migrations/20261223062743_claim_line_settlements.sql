-- +goose Up
-- #3703: what the payer says it allows on a line (835 AMT*B6), apart from what
-- it paid. NULL where the remittance does not say.
ALTER TABLE claim_payment_lines ADD COLUMN allowed_cents bigint;

-- What a payer settled on each line of a version: the sum of its payments, so
-- a reversal and its replacement net out, with the codes of the newest.
CREATE VIEW claim_line_settlements WITH (security_invoker = true) AS
SELECT cl.id AS line_id, cl.version_id, cl.practice_id,
       money.paid_cents, money.allowed_cents, money.patient_cents, money.received_at,
       newest.status_code, newest.adjustments, newest.remark_codes
  FROM claim_lines cl
  JOIN LATERAL (
        SELECT sum(pl.paid_cents)::bigint AS paid_cents,
               (CASE WHEN bool_and(pl.allowed_cents IS NOT NULL) THEN sum(pl.allowed_cents) END)::bigint AS allowed_cents,
               COALESCE(sum((SELECT sum((a ->> 'amountCents')::bigint) FROM jsonb_array_elements(pl.adjustments) a
                              WHERE a ->> 'group' = 'PR')), 0)::bigint AS patient_cents,
               max(p.received_at) AS received_at
          FROM claim_payment_lines pl
          JOIN claim_payments p ON p.id = pl.payment_id
         WHERE pl.line_id = cl.id) money ON money.received_at IS NOT NULL
  JOIN LATERAL (
        SELECT p.status_code, pl.adjustments, pl.remark_codes
          FROM claim_payment_lines pl
          JOIN claim_payments p ON p.id = pl.payment_id
         WHERE pl.line_id = cl.id
         ORDER BY p.received_at DESC, p.status_code = '22', p.id DESC
         LIMIT 1) newest ON true;

GRANT SELECT ON claim_line_settlements TO app_runtime;

CREATE INDEX claim_payment_lines_by_line ON claim_payment_lines (line_id);
CREATE INDEX claim_payments_by_received ON claim_payments (received_at);

-- Every Practice's settled lines, for the comparison of a payer's payments
-- with the rules that set the expected amounts. It crosses Practices, so it
-- returns no id, name or date of care: a Claim and a Practice are each a
-- number that means nothing outside one call.
-- +goose StatementBegin
CREATE FUNCTION claim_settlements_to_compare(p_since timestamptz)
RETURNS TABLE (claim_number bigint, practice_number bigint, payer_id text, service_id text, procedure_code text, region text,
               expected_cents integer, charge_cents integer, paid_cents bigint, allowed_cents bigint, patient_cents bigint,
               codes jsonb, received_on date)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    WITH newest AS (
        SELECT DISTINCT ON (v.claim_id) v.claim_id, v.id, v.frequency_code
          FROM claim_versions v
          JOIN practices pr ON pr.id = v.practice_id AND NOT pr.for_testing
         WHERE EXISTS (SELECT 1 FROM claim_payments p WHERE p.version_id = v.id)
         ORDER BY v.claim_id, v.version DESC
    )
    SELECT dense_rank() OVER (ORDER BY n.claim_id), dense_rank() OVER (ORDER BY s.practice_id),
           cl.payer_id, cl.service_id, cl.procedure_code, cl.region, cl.expected_cents, cl.charge_cents,
           s.paid_cents, s.allowed_cents, s.patient_cents,
           jsonb_path_query_array(s.adjustments, '$[*] ? (@.group != "PR").code') || s.remark_codes,
           (s.received_at AT TIME ZONE 'UTC')::date
      FROM newest n
      JOIN claim_line_settlements s ON s.version_id = n.id
      JOIN claim_lines cl ON cl.id = s.line_id
     WHERE n.frequency_code <> '8' AND s.status_code <> '22' AND s.received_at >= p_since
     ORDER BY 1, cl.position
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION claim_settlements_to_compare(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_settlements_to_compare(timestamptz) TO app_runtime;

-- +goose Down
DROP FUNCTION claim_settlements_to_compare(timestamptz);
DROP INDEX claim_payments_by_received;
DROP INDEX claim_payment_lines_by_line;
DROP VIEW claim_line_settlements;
ALTER TABLE claim_payment_lines DROP COLUMN allowed_cents;
