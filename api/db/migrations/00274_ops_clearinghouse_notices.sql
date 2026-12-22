-- +goose Up
-- #3490
ALTER TABLE clearinghouse_consent_withdrawals
    ADD COLUMN told_act_id uuid REFERENCES operator_acts (id),
    ADD COLUMN given_again_by uuid REFERENCES staff (id),
    ADD COLUMN given_again_at timestamptz,
    ADD COLUMN given_again_told_at timestamptz,
    ADD COLUMN given_again_told_act_id uuid REFERENCES operator_acts (id);

ALTER TABLE clearinghouse_providers ADD COLUMN registered_at timestamptz NOT NULL DEFAULT now();

GRANT UPDATE (given_again_by, given_again_at) ON clearinghouse_consent_withdrawals TO app_runtime;

-- +goose StatementBegin
CREATE FUNCTION ops_clearinghouse_notices(p_notice_id uuid, p_limit integer)
RETURNS TABLE (
    id uuid, practice_id uuid, practice_name text, for_testing boolean, change text,
    withdrawn_at timestamptz, given_again_at timestamptz,
    billing_name text, npi text, provider_id text, enrollments jsonb, total bigint
)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT w.id, p.id, p.name, p.for_testing,
           CASE WHEN w.given_again_at IS NULL THEN 'withdrawn' ELSE 'given_again' END,
           w.withdrawn_at, w.given_again_at,
           COALESCE(p.billing_name, ''), COALESCE(p.billing_npi, ''), cp.provider_id,
           e.held, count(*) OVER ()
      FROM (SELECT DISTINCT ON (practice_id) *
              FROM clearinghouse_consent_withdrawals
             ORDER BY practice_id, withdrawn_at DESC, id DESC) w
      JOIN practices p ON p.id = w.practice_id
      JOIN clearinghouse_providers cp ON cp.practice_id = p.id
       AND (w.given_again_at IS NULL OR cp.registered_at <= w.given_again_at)
     CROSS JOIN LATERAL (
           SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'enrollmentId', pe.enrollment_id, 'payerId', pe.payer_id,
                      'transactionType', pe.transaction_type, 'status', pe.status)
                      ORDER BY pe.requested_at, pe.transaction_type, pe.id), '[]') AS held
             FROM payer_enrollments pe
            WHERE pe.practice_id = p.id AND pe.enrollment_id IS NOT NULL
              AND pe.status IN ('clearinghouse_action_required', 'provider_action_required', 'provisioning', 'live')
     ) e
     WHERE (w.clearinghouse_told_at IS NULL OR (w.given_again_at IS NOT NULL AND w.given_again_told_at IS NULL))
       AND (p_notice_id IS NULL OR w.id = p_notice_id)
     ORDER BY COALESCE(w.given_again_at, w.withdrawn_at), w.id
     LIMIT p_limit
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_record_clearinghouse_notice(p_notice_id uuid, p_change text, p_operator_act_id uuid, p_sent_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_practice_id uuid;
BEGIN
    SELECT w.practice_id INTO v_practice_id
      FROM clearinghouse_consent_withdrawals w WHERE w.id = p_notice_id FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM ops_clearinghouse_notices(p_notice_id, 1) n WHERE n.change = p_change) THEN
        RETURN false;
    END IF;
    UPDATE clearinghouse_consent_withdrawals w
       SET clearinghouse_told_at = COALESCE(w.clearinghouse_told_at, p_sent_at),
           told_act_id = COALESCE(w.told_act_id, p_operator_act_id),
           given_again_told_at = CASE WHEN w.given_again_at IS NULL THEN NULL ELSE COALESCE(w.given_again_told_at, p_sent_at) END,
           given_again_told_act_id = CASE WHEN w.given_again_at IS NULL THEN NULL ELSE COALESCE(w.given_again_told_act_id, p_operator_act_id) END
     WHERE w.practice_id = v_practice_id
       AND (w.clearinghouse_told_at IS NULL OR (w.given_again_at IS NOT NULL AND w.given_again_told_at IS NULL));
    RETURN true;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_clearinghouse_notices(uuid, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_record_clearinghouse_notice(uuid, text, uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_clearinghouse_notices(uuid, integer) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_record_clearinghouse_notice(uuid, text, uuid, timestamptz) TO ops_runtime;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded')) NOT VALID;

DROP FUNCTION ops_record_clearinghouse_notice(uuid, text, uuid, timestamptz);
DROP FUNCTION ops_clearinghouse_notices(uuid, integer);

ALTER TABLE clearinghouse_providers DROP COLUMN registered_at;

REVOKE UPDATE (given_again_by, given_again_at) ON clearinghouse_consent_withdrawals FROM app_runtime;
ALTER TABLE clearinghouse_consent_withdrawals
    DROP COLUMN given_again_told_act_id,
    DROP COLUMN given_again_told_at,
    DROP COLUMN given_again_at,
    DROP COLUMN given_again_by,
    DROP COLUMN told_act_id;
