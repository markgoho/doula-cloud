# 00284: why a late Claim is late

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_submissions
    ADD CONSTRAINT claim_submissions_delay_shape CHECK ((delay_reason IS NULL) = (delay_ended_on IS NULL))
```

Both columns are added by this migration with no default, so every existing
row holds NULL in each, which the constraint passes.
