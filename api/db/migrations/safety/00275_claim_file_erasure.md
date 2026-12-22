# 00275_claim_file_erasure.sql

The new CHECK reads a column this same migration adds.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_files ADD CONSTRAINT claim_files_erased_holds_no_raw CHECK (raw_erased_at IS NULL OR raw IS NULL)
```

`raw_erased_at` is added in the statement just above it, without a default, so every existing row holds NULL in it and satisfies the predicate. No existing row can violate it.
