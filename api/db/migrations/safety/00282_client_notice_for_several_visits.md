# 00282 — the Client's notice of several Visits

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE visit_request_notice_outbox
    ADD CONSTRAINT visit_request_notice_outbox_one_subject CHECK (
        (request_id IS NOT NULL AND engagement_id IS NULL AND visit_ids IS NULL)
        OR (request_id IS NULL AND engagement_id IS NOT NULL AND visit_ids IS NOT NULL AND cardinality(visit_ids) > 0)
    )
```

`request_id` was NOT NULL from the table's first migration (00271), so every
existing row holds one. `engagement_id` and `visit_ids` are added by this
migration with no default, so every existing row holds NULL in both. Each row
therefore passes the constraint's first arm.
