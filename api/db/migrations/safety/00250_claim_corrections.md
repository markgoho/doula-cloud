# 00250_claim_corrections.sql

The new CHECK relates two columns this same migration adds and the frequency code of each row.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_resubmission_names_original CHECK (
        (frequency_code = '1') = (corrects_version_id IS NULL AND payer_claim_number IS NULL)
        AND (frequency_code = '1' OR (corrects_version_id IS NOT NULL AND payer_claim_number IS NOT NULL)))
```

Both columns are added in the statement just above it, without a default, so every existing row holds NULL in both. A row with frequency code 1 satisfies the predicate. A row with code 7 or 8 would not, but no send writes one before this migration: the send, the correction and the void arrive with it (#3476), and until then the builder sets no resubmission, so no existing row holds either code.
