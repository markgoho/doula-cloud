-- +goose Up
-- Support clearing a second factor ends every session of the login, so it
-- ends the assistants the login connected too (#4636, ADR-0086).
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ops_record_second_factor_cleared(p_staff_id uuid, p_operator_act_id uuid, p_created_at timestamptz)
RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_identity_uid text;
BEGIN
    SELECT s.identity_uid INTO v_identity_uid FROM staff s WHERE s.id = p_staff_id AND s.deleted_at IS NULL;
    IF v_identity_uid IS NULL THEN
        RETURN NULL;
    END IF;
    DELETE FROM sessions WHERE identity_uid = v_identity_uid;
    PERFORM end_assistant_connections(v_identity_uid);
    INSERT INTO session_notice_outbox (identity_uid, kind) VALUES (v_identity_uid, 'session_revoked')
        ON CONFLICT (identity_uid) WHERE status = 'pending' AND kind = 'session_revoked' DO NOTHING;
    INSERT INTO session_notice_outbox (identity_uid, kind) VALUES (v_identity_uid, 'mfa_recovery_cleared')
        ON CONFLICT (identity_uid) WHERE status = 'pending' AND kind = 'mfa_recovery_cleared' DO NOTHING;
    INSERT INTO staff_auth_events (staff_id, actor_operator_act_id, reason, created_at)
        VALUES (p_staff_id, p_operator_act_id, 'support', p_created_at);
    RETURN v_identity_uid;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ops_record_second_factor_cleared(p_staff_id uuid, p_operator_act_id uuid, p_created_at timestamptz)
RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_identity_uid text;
BEGIN
    SELECT s.identity_uid INTO v_identity_uid FROM staff s WHERE s.id = p_staff_id AND s.deleted_at IS NULL;
    IF v_identity_uid IS NULL THEN
        RETURN NULL;
    END IF;
    DELETE FROM sessions WHERE identity_uid = v_identity_uid;
    INSERT INTO session_notice_outbox (identity_uid, kind) VALUES (v_identity_uid, 'session_revoked')
        ON CONFLICT (identity_uid) WHERE status = 'pending' AND kind = 'session_revoked' DO NOTHING;
    INSERT INTO session_notice_outbox (identity_uid, kind) VALUES (v_identity_uid, 'mfa_recovery_cleared')
        ON CONFLICT (identity_uid) WHERE status = 'pending' AND kind = 'mfa_recovery_cleared' DO NOTHING;
    INSERT INTO staff_auth_events (staff_id, actor_operator_act_id, reason, created_at)
        VALUES (p_staff_id, p_operator_act_id, 'support', p_created_at);
    RETURN v_identity_uid;
END
$$;
-- +goose StatementEnd
