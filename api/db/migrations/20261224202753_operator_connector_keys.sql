-- +goose Up
-- #4632: an operator's key for the connector Claude calls. It holds no
-- Practice, so ops_runtime holds the grant directly, as on
-- operator_sessions (ADR-0062). A key is turned off, never deleted, so an
-- act made with it keeps naming it.
CREATE TABLE operator_connector_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES operators (id),
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    last_used_at timestamptz,
    turned_off_at timestamptz
);
CREATE UNIQUE INDEX operator_connector_keys_one_on_idx ON operator_connector_keys (operator_id) WHERE turned_off_at IS NULL;

GRANT SELECT, INSERT ON operator_connector_keys TO ops_runtime;
GRANT UPDATE (last_used_at, turned_off_at) ON operator_connector_keys TO ops_runtime;

-- The key an act was made with, or NULL for one made on a screen in ops.
ALTER TABLE operator_acts ADD COLUMN connector_key_id uuid REFERENCES operator_connector_keys (id);

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted')) NOT VALID;
ALTER TABLE operator_acts DROP COLUMN connector_key_id;
DROP TABLE operator_connector_keys;
