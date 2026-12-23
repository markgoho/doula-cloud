-- +goose Up
-- #4093: when a row was dead-lettered, for the alert that reads new ones.
ALTER TABLE claim_submissions ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE connect_nudge_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE consultation_request_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE contract_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE coverage_gap_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE engagement_offer_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE engagement_request_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE feedback_issue_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE invoice_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE legal_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE low_credit_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE payment_received_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE payout_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE portal_address_change_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE portal_invite_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE portal_magic_link_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE practice_deletion_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE session_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE site_build_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE staff_email_change_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE staff_invite_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE staff_mfa_recovery_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE staff_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE staff_token_mail_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE superbill_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE visit_request_notice_outbox ADD COLUMN dead_lettered_at timestamptz;
ALTER TABLE welcome_credits_outbox ADD COLUMN dead_lettered_at timestamptz;

-- Every table with the column is read, so a new outbox needs no arm here.
-- A row with no reason predates 00152 and counts as retries exhausted.
-- +goose StatementBegin
CREATE FUNCTION ops_outbox_retries_exhausted(p_since timestamptz)
RETURNS TABLE (outbox text, dead_lettered integer)
    LANGUAGE plpgsql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_table text;
BEGIN
    FOR v_table IN
        SELECT c.relname
          FROM pg_attribute a
          JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r'
         WHERE c.relnamespace = 'public'::regnamespace AND a.attname = 'dead_lettered_at' AND NOT a.attisdropped
         ORDER BY c.relname
    LOOP
        RETURN QUERY EXECUTE format(
            'SELECT %L::text, count(*)::integer FROM %I
              WHERE dead_lettered_at >= $1 AND dead_letter_reason IS DISTINCT FROM ''own_data''
             HAVING count(*) > 0', v_table, v_table) USING p_since;
    END LOOP;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_outbox_retries_exhausted(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_outbox_retries_exhausted(timestamptz) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_outbox_retries_exhausted(timestamptz);
ALTER TABLE claim_submissions DROP COLUMN dead_lettered_at;
ALTER TABLE connect_nudge_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE consultation_request_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE contract_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE coverage_gap_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE engagement_offer_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE engagement_request_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE feedback_issue_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE invoice_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE legal_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE low_credit_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE payment_received_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE payout_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE portal_address_change_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE portal_invite_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE portal_magic_link_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE practice_deletion_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE session_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE site_build_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE staff_email_change_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE staff_invite_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE staff_mfa_recovery_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE staff_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE staff_token_mail_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE superbill_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE visit_request_notice_outbox DROP COLUMN dead_lettered_at;
ALTER TABLE welcome_credits_outbox DROP COLUMN dead_lettered_at;
