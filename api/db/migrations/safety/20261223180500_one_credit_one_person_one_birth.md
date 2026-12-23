# 20261223180500_one_credit_one_person_one_birth.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE engagements SET ever_completed = (status = 'completed'), first_due_date = due_date;
```

This touches every `engagements` row, and nothing can refuse any of them. Both columns were added by the statements just above, with no unique index or foreign key; `ever_completed` takes a comparison on a `NOT NULL` column, so it is never NULL, and `first_due_date` is nullable and takes a value of its own type. No trigger on `engagements` refuses an update that leaves `status`, `birth_outcome` and `pregnancy_ended_on` as they were. The migration role bypasses the row-level security policies on `engagements`.

```sql
UPDATE client_portal_users pu
   SET accepted_given_name_digest = portal_identity_digest(c.given_name),
       accepted_family_name_digest = portal_identity_digest(c.family_name),
       accepted_email_digest = portal_identity_digest(c.email)
  FROM clients c
 WHERE c.id = pu.client_id AND pu.state = 'accepted';
```

The three columns are new and nullable, with no index or foreign key. `portal_identity_digest` reads NULL as an empty string, so every accepted row gets three values. `client_id` is a foreign key to `clients`, so no accepted row is left without one. The migration role bypasses the row-level security policies on both tables.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE engagements ADD CONSTRAINT engagements_ever_completed_keeps_outcome
    CHECK (NOT ever_completed OR birth_outcome IS NOT NULL);
```

`ever_completed` is true only where the backfill found `status = 'completed'`, and the CHECK from 00094 already requires a `birth_outcome` on every completed row.

```sql
ALTER TABLE client_portal_users ADD CONSTRAINT client_portal_users_accepted_has_digests
    CHECK (
        (state = 'accepted') = (accepted_given_name_digest IS NOT NULL)
        AND (state = 'accepted') = (accepted_family_name_digest IS NOT NULL)
        AND (state = 'accepted') = (accepted_email_digest IS NOT NULL)
    );
```

The backfill above gave all three values to every `accepted` row and to no other, and the columns did not exist before it.
