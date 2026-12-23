# 20261223180837 — an answer typed from a paper remittance

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_payer_answers ADD CONSTRAINT claim_payer_answers_answer_check CHECK (
    (given_by = 'phone' AND answer IN ('denied', 'paid_at_zero') AND paid_cents IS NULL AND denial_reason IS NULL)
    OR (given_by = 'paper' AND spoke_to IS NULL AND call_reference IS NULL
        AND ((answer = 'paid' AND COALESCE(paid_cents, 0) > 0 AND denial_reason IS NULL)
             OR (answer = 'denied' AND paid_cents IS NULL)
             OR (answer = 'denied_too_late' AND paid_cents IS NULL AND denial_reason IS NULL))));
```

Every existing row was typed from a call. This migration gives it
`given_by = 'phone'` by default and NULL in the other two new columns, and the
constraint it replaces already held `answer` to the same two values, so every
existing row passes the first branch.
