# 20261223151321_written_recommendations.sql

Two CHECKs on `claim_versions`: a wider list for one that is there already, and one that relates it to a column this migration adds.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_recommendation_basis_check
        CHECK (recommendation_basis IN ('standing_order', 'written_recommendation', 'order_and_written'))
```

The CHECK it replaces allowed `standing_order` alone, so every existing row holds that or NULL. Both pass the wider list.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_names_its_written_recommendation
        CHECK ((written_recommendation_id IS NOT NULL) = (recommendation_basis IS NOT NULL AND recommendation_basis <> 'standing_order'))
```

The new column is added without a default, so it is NULL on every existing row, and each of those rests on a standing order or on nothing. Both sides are false for all of them.
