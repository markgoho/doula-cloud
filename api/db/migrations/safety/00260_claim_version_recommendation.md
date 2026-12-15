# 00260_claim_version_recommendation.sql

The new CHECK relates two columns this same migration adds.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_recommendation_has_source CHECK ((recommendation_basis IS NULL) = (recommendation_source IS NULL))
```

Both columns are added in the statement just above it, without a default, so every existing row holds NULL in both and satisfies the predicate. No existing row can violate it.
