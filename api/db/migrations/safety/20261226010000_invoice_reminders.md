# 20261226010000_invoice_reminders

## ADD CONSTRAINT ... CHECK

This reads every `invoice_notice_outbox` row, and none can be refused. The constraint of the same name dropped by the statement
just above allowed `schedule_invoice_ids` only on a `raised` row that names its own `invoice_id`. The new one allows all of
those and `reminder` rows besides.

```sql
ALTER TABLE invoice_notice_outbox ADD CONSTRAINT invoice_notice_outbox_schedule_shape CHECK (
    schedule_invoice_ids IS NULL
    OR (kind IN ('raised', 'reminder') AND invoice_id = ANY (schedule_invoice_ids))
);
```
