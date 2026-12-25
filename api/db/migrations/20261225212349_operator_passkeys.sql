-- +goose Up
-- #2426: a passkey signs an operator in and approves an act, in place of the
-- password and the authenticator code. Neither table holds a Practice, so
-- ops_runtime holds the grants directly, as on operator_sessions (ADR-0062).
-- A removed passkey's row is deleted: operator_acts keeps its name.
CREATE TABLE operator_passkeys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES operators (id),
    name text NOT NULL,
    credential_id bytea NOT NULL UNIQUE,
    public_key bytea NOT NULL,
    sign_count bigint NOT NULL,
    backup_eligible boolean NOT NULL,
    created_at timestamptz NOT NULL,
    last_used_at timestamptz
);
CREATE INDEX operator_passkeys_operator_id_idx ON operator_passkeys (operator_id);

GRANT SELECT, INSERT, DELETE ON operator_passkeys TO ops_runtime;
GRANT UPDATE (sign_count, last_used_at) ON operator_passkeys TO ops_runtime;

-- A row lives from the challenge a browser asks for to the answer that spends
-- it. It is a table because Hosting strips every cookie but __session.
CREATE TABLE operator_passkey_challenges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session jsonb NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX operator_passkey_challenges_expires_at_idx ON operator_passkey_challenges (expires_at);

GRANT SELECT, INSERT, DELETE ON operator_passkey_challenges TO ops_runtime;

-- Asking for a challenge is ops' one write with no session, so it is limited
-- by address, in doula-api's own tables (00060).
GRANT SELECT, INSERT, UPDATE ON rate_limit_buckets TO ops_runtime;
GRANT INSERT ON rate_limit_refusals TO ops_runtime;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off', 'question_marked', 'question_unmarked', 'question_deleted', 'outbox_row_requeued', 'passkey_added', 'passkey_removed'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off', 'question_marked', 'question_unmarked', 'question_deleted', 'outbox_row_requeued')) NOT VALID;
REVOKE INSERT ON rate_limit_refusals FROM ops_runtime;
REVOKE SELECT, INSERT, UPDATE ON rate_limit_buckets FROM ops_runtime;
DROP TABLE operator_passkey_challenges;
DROP TABLE operator_passkeys;
