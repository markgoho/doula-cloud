# 20261223194108_held_notice_and_who_told_the_client.sql

## DML (UPDATE / DELETE / INSERT)

```sql
UPDATE client_erasure_holds h SET client_notice = a.diff ->> 'heldNotice'
  FROM activity a
 WHERE a.subject_kind = 'client' AND a.subject_id = h.client_id AND a.action = 'erased' AND a.diff ->> 'heldNotice' IS NOT NULL
```

It writes only `client_notice`, the column added earlier in this migration, whose one constraint is NOT NULL, and the WHERE clause leaves out every entry whose value would be null. An `erased` entry's diff is a plain JSON object, never sealed, and `->>` on any other JSON gives null, not an error. A Client is erased once, so at most one entry matches a hold.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE client_erasure_holds
    ADD CONSTRAINT client_erasure_holds_told_has_who_and_when CHECK ((told_at IS NULL) = (told_by IS NULL))
```

`told_at` and `told_by` are added by the statements before it with no default, so both are null on every row that exists and the check holds.
