# 20261223224539 — postpartum hours, rate and birth date on a Superbill

## ADD CONSTRAINT ... CHECK

```sql
ALTER TABLE superbills
    ADD CONSTRAINT superbills_rate_only_with_hours
        CHECK (contract_hourly_cents IS NULL OR (include_hours AND status <> 'draft'))
```

The column is added by this migration, so every existing row holds NULL.

```sql
ALTER TABLE superbills
    ADD CONSTRAINT superbills_overnight_rate_beside_hourly
        CHECK (contract_overnight_hourly_cents IS NULL OR contract_hourly_cents IS NOT NULL)
```

The column is added by this migration, so every existing row holds NULL.

```sql
ALTER TABLE superbills
    ADD CONSTRAINT superbills_birth_date_frozen_when_chosen
        CHECK ((birth_date IS NOT NULL) = (include_birth_date AND status <> 'draft'))
```

Every existing row holds NULL and false, so both sides are false whatever its
status.

```sql
ALTER TABLE superbill_lines
    ADD CONSTRAINT superbill_lines_visit_minutes_on_postpartum
        CHECK (visit_minutes IS NULL OR (visit_minutes > 0 AND service_type = 'postpartum'))
```

The column is added by this migration, so every existing row holds NULL.

```sql
ALTER TABLE superbill_lines
    ADD CONSTRAINT superbill_lines_overnight_has_minutes
        CHECK (visit_overnight IS NULL OR visit_minutes IS NOT NULL)
```

The column is added by this migration, so every existing row holds NULL.
