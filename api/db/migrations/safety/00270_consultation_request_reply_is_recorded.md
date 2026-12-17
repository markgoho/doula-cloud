# 00270_consultation_request_reply_is_recorded.sql

The new CHECK relates two columns this same migration adds.

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE consultation_requests
    ADD CONSTRAINT consultation_requests_reply_shape
        CHECK ((replied_at IS NULL) = (replied_by_staff_id IS NULL))
```

Both columns are added in the statements just above it, without a default, so every existing row holds NULL in both and satisfies the predicate. No existing row can violate it.
