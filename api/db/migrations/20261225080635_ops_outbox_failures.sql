-- +goose Up
-- #4197: an operator sends again an outbox row that failed after its
-- retries. ops_runtime holds no grant on any outbox, so both doors are
-- functions, and neither returns a recipient, a Practice or the error.
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off', 'question_marked', 'question_unmarked', 'question_deleted', 'outbox_row_requeued'));

-- Every table with dead_lettered_at is read, as ops_outbox_retries_exhausted
-- does, and a <table>_secret_cleared CHECK (00169) says its rows lose their
-- token when they fail. The rows that can be sent again come first, so the
-- ones that cannot never fill the page. p_outbox and p_id narrow it to one.
-- +goose StatementBegin
CREATE FUNCTION ops_outbox_failures(p_outbox text, p_id uuid, p_limit integer)
RETURNS TABLE (outbox text, id uuid, attempts integer, failed_at timestamptz, blocked_by text, total integer)
    LANGUAGE plpgsql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows text;
BEGIN
    SELECT string_agg(format(
               'SELECT %L::text AS outbox, id, attempt_count AS attempts, dead_lettered_at AS failed_at, %L::text AS blocked_by
                  FROM %I WHERE status = ''dead_lettered'' AND dead_letter_reason IS DISTINCT FROM ''own_data''
                   AND ($2::uuid IS NULL OR id = $2)',
               c.relname,
               CASE WHEN c.relname = 'claim_submissions' THEN 'claim'
                    WHEN EXISTS (SELECT 1 FROM pg_constraint k
                                  WHERE k.conrelid = c.oid AND k.conname = c.relname || '_secret_cleared') THEN 'token_cleared'
               END,
               c.relname), ' UNION ALL ')
      INTO v_rows
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r'
     WHERE c.relnamespace = 'public'::regnamespace AND a.attname = 'dead_lettered_at' AND NOT a.attisdropped
       AND (p_outbox IS NULL OR c.relname = p_outbox);
    IF v_rows IS NULL THEN
        RETURN;
    END IF;
    RETURN QUERY EXECUTE
        'SELECT f.outbox, f.id, f.attempts::integer, f.failed_at, f.blocked_by, (count(*) OVER ())::integer
           FROM (' || v_rows || ') f
          ORDER BY f.blocked_by IS NOT NULL, f.failed_at DESC NULLS LAST, f.outbox, f.id
          LIMIT $1' USING p_limit, p_id;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_outbox_failures(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_outbox_failures(text, uuid, integer) TO ops_runtime;

-- outbox.TransitionRequeue: dead_lettered back to pending with every attempt
-- ahead of it. false is a row that is not failed any more, or whose event
-- already has a row waiting. A row ops_outbox_failures says is blocked is
-- never moved. site_build_outbox has no due time of its own.
-- +goose StatementBegin
CREATE FUNCTION ops_requeue_outbox_row(p_outbox text, p_id uuid, p_now timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_due text := '';
    v_moved integer;
BEGIN
    PERFORM 1 FROM ops_outbox_failures(p_outbox, p_id, 1) f WHERE f.blocked_by IS NULL;
    IF p_outbox IS NULL OR p_id IS NULL OR NOT FOUND THEN
        RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = format('public.%I', p_outbox)::regclass
                                            AND attname = 'next_attempt_at' AND NOT attisdropped) THEN
        v_due := ', next_attempt_at = $2';
    END IF;
    EXECUTE format(
        'UPDATE %I SET status = ''pending'', attempt_count = 0, dead_letter_reason = NULL, dead_lettered_at = NULL%s
          WHERE id = $1 AND status = ''dead_lettered'' AND dead_letter_reason IS DISTINCT FROM ''own_data''', p_outbox, v_due)
        USING p_id, p_now;
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    RETURN v_moved = 1;
EXCEPTION WHEN unique_violation THEN
    RETURN false;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_requeue_outbox_row(text, uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_requeue_outbox_row(text, uuid, timestamptz) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_requeue_outbox_row(text, uuid, timestamptz);
DROP FUNCTION ops_outbox_failures(text, uuid, integer);
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off', 'question_marked', 'question_unmarked', 'question_deleted')) NOT VALID;
