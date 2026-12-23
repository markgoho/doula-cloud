# 20261223190356 — the payer's claim number typed from a paper remittance

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_payer_answers ADD CONSTRAINT claim_payer_answers_number_check
    CHECK (payer_claim_number IS NULL OR (given_by = 'paper' AND answer = 'paid'));
```

This migration adds the column the constraint reads, with no default, so it is
NULL in every existing row and every existing row passes.
