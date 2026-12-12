# 00194_signup_gate_rename.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE operator_acts SET action = 'signup_address_added' WHERE action = 'pilot_address_added'
```

The only constraint on `operator_acts.action` is `operator_acts_action_check`, which this migration drops after the UPDATEs and re-adds with the new values; no other constraint, index or foreign key reads `action`. The one trigger that refuses an UPDATE, `operator_acts_refuse_update_delete`, is disabled for these statements and enabled again straight after them, in the same transaction. The UPDATE reads and writes `action` only and touches no key, so no row can refuse it.

```sql
UPDATE operator_acts SET action = 'signup_gate_opened' WHERE action = 'pilot_gate_opened'
```

Same reasoning as the statement above: it rewrites `action` alone, the new value is in the constraint added right after, and the append-only trigger is disabled for the statement.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup'))
```

`operator_acts_action_check` is dropped and re-added with the two `pilot_` values spelled `signup_`. Before the constraint is added, the two UPDATEs above have rewritten every `pilot_address_added` and `pilot_gate_opened` row, and `00161`'s version held exactly the other ten values, each of which is in the new list, so no existing row can fail the new constraint.
