# 20261225080635_ops_outbox_failures.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted', 'connector_key_made', 'connector_key_turned_off', 'question_marked', 'question_unmarked', 'question_deleted', 'outbox_row_requeued'))
```

The constraint it replaces, dropped by the statement before it, is `20261225034538`'s, which held every existing row to the first twenty-nine values. This list is those twenty-nine and one new one, so every row that satisfied the old constraint satisfies this one.
