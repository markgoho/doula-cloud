# 00281 — a Visit's planned end

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE visits
    ADD CONSTRAINT visits_scheduled_end_after_start CHECK (
        scheduled_end_at IS NULL
        OR (scheduled_at IS NOT NULL
            AND scheduled_end_at > scheduled_at
            AND scheduled_end_at - scheduled_at <= interval '25 hours')
    )
```

`scheduled_end_at` is added by this migration with no default, so every
existing row holds NULL, which the constraint's first test passes.
