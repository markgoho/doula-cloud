# 00262_ops_unit_cost.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded'))
```

The constraint it replaces, dropped by the statement before it, is `00205`'s, which held every existing row to the first fifteen values. This list is those fifteen and one new one, so every row that satisfied the old constraint satisfies this one, and no row can carry the new value before this migration runs.
