# 00289 — the Payments on a Superbill

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE payments
    ADD CONSTRAINT payments_stripe_method_on_stripe_only CHECK (stripe_method IS NULL OR kind = 'stripe')
```

`stripe_method` is added by this migration with no default, so every existing
row holds NULL, which the constraint's first test passes.
