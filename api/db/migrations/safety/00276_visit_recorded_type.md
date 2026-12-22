# 00276 — a Visit's recorded type

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE visits
    ADD CONSTRAINT visits_duration_minutes_range CHECK (duration_minutes BETWEEN 1 AND 4320)
```

The new range contains the one it replaces (1 to 1440), which every row
already satisfies, so no existing row can break it. `recorded_type` is
nullable with no default, so every existing row holds NULL, which its CHECK
passes.
