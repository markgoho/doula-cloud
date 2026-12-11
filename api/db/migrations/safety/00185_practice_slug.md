# 00185_practice_slug.sql

The slug moves from `practice_websites` to `practices` (#3173). Two statements depend on existing rows.

## ADD CONSTRAINT ... UNIQUE / PRIMARY KEY / EXCLUDE

```sql
ALTER TABLE practices ADD CONSTRAINT practices_slug_key UNIQUE (slug)
```

`practices.slug` is added in the statement just before, nullable and with no DEFAULT, so every existing `practices` row holds NULL in it. NULLs never collide in a unique constraint, so no duplicate can exist when the constraint is added. The copy that fills the column runs after it, from a source that was already unique.

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE practices p
   SET slug = w.slug
  FROM practice_websites w
 WHERE w.practice_id = p.id
   AND w.slug IS NOT NULL
```

Touches one `practices` row for each `practice_websites` row that has a slug, which is every Practice that has published a hosted page. `practice_websites.practice_id` is that table's primary key, so each `practices` row matches at most one source row. The source values were unique under `practice_websites_slug_key` (00046), so the new `practices_slug_key` cannot refuse any of them. The `practices_slug_set_once` trigger is created after this statement and in any case allows NULL to a value. `practices` has no other CHECK or trigger on `slug`, which is a new column, and no foreign key points at it.
