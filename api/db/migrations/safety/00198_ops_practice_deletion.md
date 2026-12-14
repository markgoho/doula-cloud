# 00198_ops_practice_deletion.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE practices ADD CONSTRAINT practices_deletion_request_whole CHECK (
    (deletion_requested_at IS NULL AND deletion_finalize_at IS NULL
        AND deletion_requested_by IS NULL AND deletion_requested_by_operator_act_id IS NULL)
    OR (deletion_requested_at IS NOT NULL AND deletion_finalize_at IS NOT NULL
        AND (deletion_requested_by IS NULL) <> (deletion_requested_by_operator_act_id IS NULL))
)
```

The constraint it replaces, dropped by the statement before it, is `00172`'s: a row held all of `deletion_requested_at`, `deletion_requested_by` and `deletion_finalize_at`, or none of them. The column this migration adds, `deletion_requested_by_operator_act_id`, is null on every existing row. So a row with none of the three facts satisfies the first branch, and a row with all three has `deletion_requested_by` set and the new column null, which satisfies the second branch's exclusive-or. No existing row can fail it.

```sql
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested'))
```

The constraint it replaces, dropped by the statement before it, is `00196`'s, which held every existing row to the first fourteen values. This list is those fourteen and one new one, so every row that satisfied the old constraint satisfies this one, and no row can carry the new value before this migration runs.
