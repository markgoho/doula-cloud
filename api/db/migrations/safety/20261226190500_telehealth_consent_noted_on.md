# 20261226190500_telehealth_consent_noted_on.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE telehealth_consents t
   SET noted_on = GREATEST(t.agreed_on, (t.recorded_at AT TIME ZONE p.timezone)::date)
  FROM practices p
 WHERE p.id = t.practice_id;
```

It writes one column added a statement earlier, which has no constraint yet, so no row can refuse it. No trigger is on the table.

## ALTER COLUMN ... SET NOT NULL

```sql
ALTER TABLE telehealth_consents ALTER COLUMN noted_on SET NOT NULL
```

The `UPDATE` before it reaches every row: `practice_id` is `NOT NULL` and references `practices (id)`. `agreed_on` is `NOT NULL`, and `GREATEST` skips a null, so the value is never null.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE telehealth_consents ADD CONSTRAINT telehealth_consents_noted_once_given CHECK (noted_on >= agreed_on)
```

`GREATEST(t.agreed_on, ...)` is never earlier than `agreed_on`.
