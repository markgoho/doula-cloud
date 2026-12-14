# 00207_invoice_raised_locally.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE invoices SET status = 'void' WHERE status = 'draft'
```

It writes `status` from `draft` to `void`, both members of the enum as it stands at this point, so no row can fail the cast. The only constraints that read `status` or `paid_at` together (`invoices_paid_at_only_while_paid`) are dropped in the statements just after, and a draft never carried `paid_at` (every move into `paid` writes it, and a draft is not `paid`), so the move to `void` holds under the old check too. No trigger fires on `status`.

## ALTER COLUMN ... TYPE

```sql
ALTER TABLE invoices ALTER COLUMN status TYPE invoice_status USING status::text::invoice_status
```

The new `invoice_status` holds `open`, `paid`, `uncollectible` and `void`. The UPDATE above leaves no row at `draft`, the one value the new type lacks, so the `status::text` cast cannot fail on any row. The column default, the two CHECKs and the two partial indexes that name `status` are dropped before the statement and recreated after it, and the policies that named it are dropped and recreated, so nothing is left reading the old type.

## CREATE UNIQUE INDEX

```sql
CREATE UNIQUE INDEX invoices_stripe_payment_intent_unique ON invoices (stripe_payment_intent_id) WHERE stripe_payment_intent_id IS NOT NULL
```

`stripe_payment_intent_id` is added in the statement before it and is NULL on every existing row, and the index is partial on `IS NOT NULL`, so no existing row is indexed and none can collide.
