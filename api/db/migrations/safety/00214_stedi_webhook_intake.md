# 00214_stedi_webhook_intake.sql

The new CHECK only widens the allowed set of `webhook_arrivals.route`.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE webhook_arrivals ADD CONSTRAINT webhook_arrivals_route_check CHECK (route IN (
    'stripe_platform', 'stripe_connect', 'stripe_account', 'mailgun', 'stedi'
))
```

The constraint it replaces (00151) allowed the same list without `'stedi'`, and the column is `NOT NULL`. Every existing row therefore holds a value in the old list, which is a subset of the new one, and no existing row can violate the new predicate. The old constraint is dropped in the same migration and transaction, so no row is ever unconstrained.
