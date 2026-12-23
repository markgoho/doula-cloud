# 20261223085022_hold_finished_by_deletion.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE client_erasure_holds
    ADD CONSTRAINT client_erasure_holds_finished_by_has_when CHECK (finished_by IS NULL OR finished_at IS NOT NULL)
```

The constraint dropped just above it (00259) required `finished_at` and `finished_by` to be both empty or both set. Both kinds of row pass the new one, which only stops refusing a row with a time and no Staff member.
