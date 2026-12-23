# 00283 — the reason on a declined Offer

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE engagement_offers
    ADD CONSTRAINT engagement_offers_decline_reason CHECK (
        decline_reason IS NULL
        OR (state = 'declined' AND char_length(decline_reason) BETWEEN 1 AND 500)
    )
```

`decline_reason` is added by this migration with no default, so every
existing row holds NULL, which the constraint's first test passes.
