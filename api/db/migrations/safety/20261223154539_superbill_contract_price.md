# 20261223154539 — the Contract's price on a Superbill

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE superbills
    ADD CONSTRAINT superbills_contract_price_frozen_when_chosen
        CHECK ((contract_price_cents IS NOT NULL) = (include_contract_price AND status <> 'draft'))
```

Both columns are added by this migration, so every existing row holds NULL
and false, and the two sides are both false whatever its status.

```sql
ALTER TABLE superbills
    ADD CONSTRAINT superbills_contract_price_covers_amount_paid
        CHECK (contract_price_cents >= amount_paid_cents)
```

Every existing row holds a NULL price, so the comparison is NULL, which a
CHECK passes.
