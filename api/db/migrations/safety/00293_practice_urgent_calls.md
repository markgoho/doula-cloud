# 00293: a Practice's number for urgent calls

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE practices ADD CONSTRAINT practices_urgent_call_both_or_neither CHECK ((urgent_call_phone IS NULL) = (urgent_call_line IS NULL))
```

Both columns are added by the same statement with no default, so every
existing row holds NULL in each, which the constraint passes.
