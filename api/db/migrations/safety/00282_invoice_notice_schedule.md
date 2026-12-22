# 00282 — one notice for a payment schedule

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE invoice_notice_outbox
    ADD CONSTRAINT invoice_notice_outbox_schedule_shape CHECK (
        schedule_invoice_ids IS NULL
        OR (kind = 'raised' AND invoice_id = ANY (schedule_invoice_ids))
    )
```

`schedule_invoice_ids` is added by this migration with no default, so every
existing row holds NULL, which the constraint's first test passes.
