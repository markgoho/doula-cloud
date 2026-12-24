# 20261223215455_contract_added_hours.sql

The migration adds `added_cents` to `contracts`, with a default of 0, and restates one CHECK to read it.

## ADD CONSTRAINT ... CHECK

Every existing row holds `added_cents = 0`. A row with no `hourly_cents` takes the first branch, `added_cents = 0`. A row with one takes the second, where `amount_cents - added_cents` is `amount_cents`, so the test is the one `contracts_amount_agrees_with_hours` already held the row to until the statement before this one dropped it.

```sql
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    CASE WHEN hourly_cents IS NULL THEN added_cents = 0
    ELSE added_cents >= 0
         AND abs((amount_cents - added_cents) * 60
                 - postpartum_minutes * hourly_cents
                 - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60
    END
)
```
