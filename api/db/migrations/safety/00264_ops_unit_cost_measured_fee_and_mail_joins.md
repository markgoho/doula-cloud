# 00264_ops_unit_cost_measured_fee_and_mail_joins.sql

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE credit_ledger ADD CONSTRAINT credit_ledger_fee_on_purchase CHECK (
    stripe_fee_cents IS NULL OR (origin = 'purchase' AND stripe_fee_cents >= 0)
)
```

The constraint names `stripe_fee_cents`, a column the statement before it adds in the same migration. Every row the table already holds takes that column's default, null, so the first arm of the check is true for each of them, and no row can carry a fee before this migration runs.
