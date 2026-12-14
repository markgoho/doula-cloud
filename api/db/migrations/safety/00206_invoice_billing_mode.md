# 00206_invoice_billing_mode.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE invoices SET billing_mode = CASE WHEN stripe_invoice_id IS NULL THEN 'by_hand'::practice_billing_mode ELSE 'stripe'::practice_billing_mode END
```

It writes only `billing_mode`, the column added in the statement before it, which has no constraint, index or foreign key yet. The set-once trigger is created after this statement, so it cannot refuse it. It reads `stripe_invoice_id`, which is nullable, and the CASE covers both of its states, so no row can fail it.

## ALTER COLUMN ... SET NOT NULL

```sql
ALTER TABLE invoices ALTER COLUMN billing_mode SET NOT NULL
```

The UPDATE above sets `billing_mode` on every row, and its CASE has no branch that yields NULL, so no row is left null when the constraint is added.
