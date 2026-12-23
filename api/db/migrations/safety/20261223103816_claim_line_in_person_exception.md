# 20261223103816 — the exception stated on a Claim line

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_lines
    ADD CONSTRAINT claim_lines_exception_has_who_and_when CHECK (
        (in_person_exception IS NULL) = (exception_stated_by IS NULL) AND (in_person_exception IS NULL) = (exception_stated_at IS NULL))
```

The three columns are added by this migration with no default, so every
existing row holds NULL in all of them, which the constraint passes.
