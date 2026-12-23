# 20261223171054_postpartum_hours.sql

The migration adds four nullable columns with no default to `contracts`, and two CHECKs over them.

## ADD CONSTRAINT ... CHECK

`contracts_postpartum_hours_shape`: the four columns are new, so every existing row holds null in each. `hourly_cents IS NULL` takes the first branch, where `overnight_minutes IS NULL`, `overnight_hourly_cents IS NULL` and `postpartum_minutes IS NULL` are all true.

`contracts_amount_agrees_with_hours`: `hourly_cents IS NULL` is true for every existing row, so the CHECK admits it whatever its `amount_cents`.
