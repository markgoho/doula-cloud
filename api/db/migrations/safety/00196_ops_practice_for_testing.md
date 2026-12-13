# 00196_ops_practice_for_testing.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing'))
```

The constraint it replaces, dropped by the statement before it, is `00194`'s, which held every existing row to the first twelve values. This list is those twelve and two new ones, so every row that satisfied the old constraint satisfies this one, and no row can carry either new value before this migration runs.
