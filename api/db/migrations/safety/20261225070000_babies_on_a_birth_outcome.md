# 20261225070000_babies_on_a_birth_outcome

## ADD CONSTRAINT ... CHECK

This touches every `engagements` row, and nothing can refuse any of them. Both columns were added by the statements just above,
so every existing row holds `babies = 1` and `babies_born_alive IS NULL`. Each of the three conditions passes on those values
whatever the row's `birth_outcome` is.

```sql
ALTER TABLE engagements ADD CONSTRAINT engagements_babies_follow_the_outcome CHECK (
    babies BETWEEN 1 AND 9
    AND (babies = 1 OR (birth_outcome IS NOT NULL AND birth_outcome <> 'unknown'))
    AND (babies_born_alive IS NULL
         OR (birth_outcome IS NOT NULL AND birth_outcome = 'live_birth'
             AND babies_born_alive >= 1 AND babies_born_alive < babies))
);
```
