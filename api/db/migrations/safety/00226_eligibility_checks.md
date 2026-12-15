# 00226_eligibility_checks.sql

The foreign key points a nullable column at a table this migration creates empty.

## ADD CONSTRAINT ... FOREIGN KEY

```sql
ALTER TABLE payer_periods
    ADD CONSTRAINT payer_periods_confirmed_by_check_fk
    FOREIGN KEY (confirmed_by_check_id) REFERENCES eligibility_checks (id)
```

`eligibility_checks` is created in this migration and holds no row, and nothing before this migration wrote `payer_periods.confirmed_by_check_id` (#3466 left it NULL, with no check to name). Every existing row is NULL, which a foreign key never refuses, so no row can break it.
