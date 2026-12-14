-- +goose Up
-- #3403: a Platform operator starts the Deletion of a Practice that is for
-- testing, from ops. It is the same Deletion an Owner starts: the same
-- three facts on practices, the same two outbox rows, the same window, and
-- the finalize worker carries it to the Deleted list. What differs is who
-- asked, and an operator is not a Staff row, so the request names its
-- operator act in place of a Staff member.

ALTER TABLE practices ADD COLUMN deletion_requested_by_operator_act_id uuid REFERENCES operator_acts (id);

-- 00172's whole-request rule, restated: a request is all of its facts or
-- none, and names exactly one requester, a Staff member or an operator act.
ALTER TABLE practices DROP CONSTRAINT practices_deletion_request_whole;
ALTER TABLE practices ADD CONSTRAINT practices_deletion_request_whole CHECK (
    (deletion_requested_at IS NULL AND deletion_finalize_at IS NULL
        AND deletion_requested_by IS NULL AND deletion_requested_by_operator_act_id IS NULL)
    OR (deletion_requested_at IS NOT NULL AND deletion_finalize_at IS NOT NULL
        AND (deletion_requested_by IS NULL) <> (deletion_requested_by_operator_act_id IS NULL))
);

-- Whether any Client of the Practice carries a draft or open Invoice:
-- what refuses a Deletion, an Owner's or an operator's. Granted to no
-- role; the ops functions below call it with their owner's rights.
-- +goose StatementBegin
CREATE FUNCTION practice_has_unsettled_invoices(p_practice_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM invoices i
          JOIN contracts ct ON ct.id = i.contract_id
          JOIN engagements e ON e.id = ct.engagement_id
         WHERE e.practice_id = p_practice_id AND i.status IN ('draft', 'open')
    )
$$;
-- +goose StatementEnd

-- The check page's read: a Practice that is not yet deleted, its mark, its
-- standing, and what would refuse a Deletion.
-- +goose StatementBegin
CREATE FUNCTION ops_practice_deletion(p_practice_id uuid)
RETURNS TABLE (practice_name text, for_testing boolean, standing text, finalize_at timestamptz, has_unsettled_invoices boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.name, p.for_testing, p.standing::text, p.deletion_finalize_at, practice_has_unsettled_invoices(p.id)
      FROM practices p
     WHERE p.id = p_practice_id AND p.standing <> 'deleted'
$$;
-- +goose StatementEnd

-- Opens the window and enqueues the day-23 reminder and the finalization,
-- as the Owner's request does, upserting onto a pending row a restore left.
-- Only a Practice that is for testing, active and free of unsettled
-- Invoices moves; false when it did not.
-- +goose StatementBegin
CREATE FUNCTION ops_start_practice_deletion(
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

REVOKE EXECUTE ON FUNCTION practice_has_unsettled_invoices(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_practice_deletion(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_start_practice_deletion(uuid, uuid, timestamptz, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_practice_deletion(uuid) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_start_practice_deletion(uuid, uuid, timestamptz, timestamptz, timestamptz) TO ops_runtime;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing')) NOT VALID;

DROP FUNCTION ops_start_practice_deletion(uuid, uuid, timestamptz, timestamptz, timestamptz);
DROP FUNCTION ops_practice_deletion(uuid);
DROP FUNCTION practice_has_unsettled_invoices(uuid);

ALTER TABLE practices DROP CONSTRAINT practices_deletion_request_whole;
ALTER TABLE practices ADD CONSTRAINT practices_deletion_request_whole CHECK (
    (deletion_requested_at IS NULL) = (deletion_requested_by IS NULL)
    AND (deletion_requested_at IS NULL) = (deletion_finalize_at IS NULL)
) NOT VALID;
ALTER TABLE practices DROP COLUMN deletion_requested_by_operator_act_id;
