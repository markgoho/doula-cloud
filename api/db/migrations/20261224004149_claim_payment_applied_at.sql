-- +goose Up
-- #4440: when a payment whose answer waited for its mailing was applied. NULL
-- where it was applied as it came, on received_at.
ALTER TABLE claim_payments ADD COLUMN applied_at timestamptz;

-- The window counts from the day a payment was applied. The day returned is
-- still the day the answer came.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION claim_settlements_to_compare(p_since timestamptz)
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
     WHERE n.frequency_code <> '8' AND s.status_code <> '22' AND (
            SELECT max(COALESCE(p.applied_at, p.received_at))
              FROM claim_payment_lines pl
              JOIN claim_payments p ON p.id = pl.payment_id
             WHERE pl.line_id = s.line_id) >= p_since
     ORDER BY 1, cl.position
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION claim_settlements_to_compare(p_since timestamptz)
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

ALTER TABLE claim_payments DROP COLUMN applied_at;
