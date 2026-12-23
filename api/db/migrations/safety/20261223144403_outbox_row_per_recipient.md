# 20261223144403_outbox_row_per_recipient.sql

Every index and constraint here allows more than the one it replaces, and the one it replaces already held for every existing row.

## CREATE UNIQUE INDEX

```sql
CREATE UNIQUE INDEX low_credit_outbox_one_pending
    ON low_credit_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;
```

The index dropped just above held `(practice_id)` unique over every pending row. This one covers a part of those rows, so no two of them can collide.

```sql
CREATE UNIQUE INDEX payout_outbox_one_pending
    ON payout_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;
```

The index dropped just above held `(practice_id)` unique over every pending row. This one covers a part of those rows, so no two of them can collide.

```sql
CREATE UNIQUE INDEX connect_nudge_outbox_one_pending
    ON connect_nudge_outbox (practice_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;
```

The index dropped just above held `(practice_id)` unique over every pending row. This one covers a part of those rows, so no two of them can collide.

```sql
CREATE UNIQUE INDEX practice_deletion_outbox_one_pending
    ON practice_deletion_outbox (practice_id, act)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;
```

The index dropped just above held `(practice_id, act)` unique over every pending row. This one covers a part of those rows, so no two of them can collide.

```sql
CREATE UNIQUE INDEX coverage_gap_outbox_one_pending
    ON coverage_gap_outbox (gap_id)
    WHERE status = 'pending' AND recipient_staff_id IS NULL;
```

The index dropped just above held `(gap_id)` unique over every pending row. This one covers a part of those rows, so no two of them can collide.

## ADD CONSTRAINT ... UNIQUE / PRIMARY KEY / EXCLUDE

```sql
ALTER TABLE payment_received_outbox ADD CONSTRAINT payment_received_outbox_one_per_recipient UNIQUE NULLS NOT DISTINCT (payment_id, recipient_staff_id);
```

The constraint dropped just above held `payment_id` unique by itself, so `(payment_id, recipient_staff_id)` is unique for every existing row, whose `recipient_staff_id` is NULL.

```sql
ALTER TABLE welcome_credits_outbox ADD CONSTRAINT welcome_credits_outbox_one_per_recipient UNIQUE NULLS NOT DISTINCT (practice_id, recipient_staff_id);
```

The constraint dropped just above held `practice_id` unique by itself, so `(practice_id, recipient_staff_id)` is unique for every existing row, whose `recipient_staff_id` is NULL.
