## CREATE UNIQUE INDEX

`granted_to_staff_id` is added by the statement before this one with no
default, so every existing `credit_ledger` row holds NULL in it. NULL is
distinct from NULL in a unique index, so no existing row can refuse it.

```sql
CREATE UNIQUE INDEX credit_ledger_one_grant_per_staff ON credit_ledger (granted_to_staff_id)
```
