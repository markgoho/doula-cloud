-- +goose Up
-- #4196: a mail to several Staff members has one row for each of them. The row
-- is queued with no recipient; its first attempt gives it one and adds a row for
-- each other person. So 'one pending row' is now one row nobody has tried.
ALTER TABLE low_credit_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE payout_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE payment_received_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE connect_nudge_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE practice_deletion_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE welcome_credits_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);
ALTER TABLE coverage_gap_outbox ADD COLUMN recipient_staff_id uuid REFERENCES staff (id);

DROP INDEX low_credit_outbox_one_pending;
CREATE UNIQUE INDEX low_credit_outbox_one_pending
    ON low_credit_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;

DROP INDEX payout_outbox_one_pending;
CREATE UNIQUE INDEX payout_outbox_one_pending
    ON payout_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;

DROP INDEX connect_nudge_outbox_one_pending;
CREATE UNIQUE INDEX connect_nudge_outbox_one_pending
    ON connect_nudge_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;

DROP INDEX practice_deletion_outbox_one_pending;
CREATE UNIQUE INDEX practice_deletion_outbox_one_pending
    ON practice_deletion_outbox (practice_id, act)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;

DROP INDEX coverage_gap_outbox_one_pending;
CREATE UNIQUE INDEX coverage_gap_outbox_one_pending
    ON coverage_gap_outbox (gap_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;

ALTER TABLE payment_received_outbox DROP CONSTRAINT payment_received_outbox_payment_id_key;
ALTER TABLE payment_received_outbox ADD CONSTRAINT payment_received_outbox_one_per_recipient UNIQUE NULLS NOT DISTINCT (payment_id, recipient_staff_id);

ALTER TABLE welcome_credits_outbox DROP CONSTRAINT welcome_credits_outbox_practice_id_key;
ALTER TABLE welcome_credits_outbox ADD CONSTRAINT welcome_credits_outbox_one_per_recipient UNIQUE NULLS NOT DISTINCT (practice_id, recipient_staff_id);

-- Who was mailed is now each 'sent' row's own recipient.
ALTER TABLE connect_nudge_outbox DROP COLUMN notified_owner_staff_ids;
ALTER TABLE welcome_credits_outbox DROP COLUMN notified_owner_staff_ids;
ALTER TABLE coverage_gap_outbox DROP COLUMN notified_staff_ids;

-- ops_start_practice_deletion (00205), restated for the index above.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ops_start_practice_deletion(
    p_practice_id uuid, p_operator_act_id uuid, p_requested_at timestamptz,
    p_finalize_at timestamptz, p_reminder_at timestamptz
)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE practices
       SET deletion_requested_at = p_requested_at,
           deletion_requested_by_operator_act_id = p_operator_act_id,
           deletion_finalize_at = p_finalize_at
     WHERE id = p_practice_id AND for_testing AND standing = 'active'
       AND NOT practice_has_unsettled_invoices(id);
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at)
    VALUES (p_practice_id, 'reminder', p_reminder_at), (p_practice_id, 'finalize', p_finalize_at)
    ON CONFLICT (practice_id, act) WHERE status = 'pending' AND recipient_staff_id IS NULL
    DO UPDATE SET next_attempt_at = EXCLUDED.next_attempt_at, attempt_count = 0, last_error = NULL;
    RETURN true;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- Works only while no event has rows for two recipients.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION ops_start_practice_deletion(
    p_practice_id uuid, p_operator_act_id uuid, p_requested_at timestamptz,
    p_finalize_at timestamptz, p_reminder_at timestamptz
)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE practices
       SET deletion_requested_at = p_requested_at,
           deletion_requested_by_operator_act_id = p_operator_act_id,
           deletion_finalize_at = p_finalize_at
     WHERE id = p_practice_id AND for_testing AND standing = 'active'
       AND NOT practice_has_unsettled_invoices(id);
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at)
    VALUES (p_practice_id, 'reminder', p_reminder_at), (p_practice_id, 'finalize', p_finalize_at)
    ON CONFLICT (practice_id, act) WHERE status = 'pending'
    DO UPDATE SET next_attempt_at = EXCLUDED.next_attempt_at, attempt_count = 0, last_error = NULL;
    RETURN true;
END
$$;
-- +goose StatementEnd

ALTER TABLE connect_nudge_outbox ADD COLUMN notified_owner_staff_ids uuid[];
ALTER TABLE welcome_credits_outbox ADD COLUMN notified_owner_staff_ids uuid[];
ALTER TABLE coverage_gap_outbox ADD COLUMN notified_staff_ids uuid[];
ALTER TABLE payment_received_outbox DROP CONSTRAINT payment_received_outbox_one_per_recipient;
ALTER TABLE payment_received_outbox ADD CONSTRAINT payment_received_outbox_payment_id_key UNIQUE (payment_id);
ALTER TABLE welcome_credits_outbox DROP CONSTRAINT welcome_credits_outbox_one_per_recipient;
ALTER TABLE welcome_credits_outbox ADD CONSTRAINT welcome_credits_outbox_practice_id_key UNIQUE (practice_id);
DROP INDEX low_credit_outbox_one_pending;
CREATE UNIQUE INDEX low_credit_outbox_one_pending
    ON low_credit_outbox (practice_id)
    WHERE status = 'pending';
DROP INDEX payout_outbox_one_pending;
CREATE UNIQUE INDEX payout_outbox_one_pending
    ON payout_outbox (practice_id)
    WHERE status = 'pending';
DROP INDEX connect_nudge_outbox_one_pending;
CREATE UNIQUE INDEX connect_nudge_outbox_one_pending
    ON connect_nudge_outbox (practice_id)
    WHERE status = 'pending';
DROP INDEX practice_deletion_outbox_one_pending;
CREATE UNIQUE INDEX practice_deletion_outbox_one_pending
    ON practice_deletion_outbox (practice_id, act)
    WHERE status = 'pending';
DROP INDEX coverage_gap_outbox_one_pending;
CREATE UNIQUE INDEX coverage_gap_outbox_one_pending
    ON coverage_gap_outbox (gap_id)
    WHERE status = 'pending';
ALTER TABLE low_credit_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE payout_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE payment_received_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE connect_nudge_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE practice_deletion_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE welcome_credits_outbox DROP COLUMN recipient_staff_id;
ALTER TABLE coverage_gap_outbox DROP COLUMN recipient_staff_id;
