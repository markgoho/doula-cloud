# 00195_practices_for_testing.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE practices SET for_testing = true WHERE slug = 'bounce-loop-proof-743'
```

It writes only `for_testing`, the column added in the statement before it: a `boolean NOT NULL` with no constraint, index or foreign key that reads it. `00185`'s `practices_slug_set_once` trigger refuses a change to `slug` only, and this statement leaves `slug` alone. `slug` is unique, so the statement touches at most one row, and none on a database that has no Practice with that slug.
