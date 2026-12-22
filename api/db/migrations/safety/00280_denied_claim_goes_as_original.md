# 00280_denied_claim_goes_as_original.sql

Each new constraint is weaker than the one it replaces, so every row the old one let in passes.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_resubmission_names_original CHECK (
        (frequency_code = '1' AND payer_claim_number IS NULL)
        OR (frequency_code <> '1' AND corrects_version_id IS NOT NULL AND payer_claim_number IS NOT NULL))
```

The constraint dropped just above it (00250) required a row with frequency code 1 to hold NULL in both columns, and any other row to hold a value in both. The first kind passes the first branch, and the second kind passes the second.

## ADD CONSTRAINT ... UNIQUE / PRIMARY KEY / EXCLUDE

```sql
ALTER TABLE claim_payments
    ADD CONSTRAINT claim_payments_once_per_remittance UNIQUE (practice_id, trace_number, version_id, status_code)
```

The constraint dropped just above it (00248) made `(practice_id, trace_number, version_id)` unique. Rows that differ in those three columns differ in the four.
