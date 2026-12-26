# care_added_to_any_contract.sql

The migration lets care be added to a signed Contract that is not sold by the hour, and widens the two CHECKs that said it could not.

## ADD CONSTRAINT ... CHECK

`description` is added by the statement before the first one, so it is NULL on every existing row, and those rows take the first branch. There `minutes` and `hourly_cents` were `NOT NULL` until that same statement, and the rest is the test `contract_added_hours_shape` already held the row to until the statement between dropped it.

```sql
ALTER TABLE contract_added_hours ADD CONSTRAINT contract_added_hours_shape CHECK (
    CASE WHEN description IS NULL THEN
        minutes IS NOT NULL AND hourly_cents IS NOT NULL
        AND (overnight_minutes IS NULL) = (overnight_hourly_cents IS NULL)
        AND minutes + COALESCE(overnight_minutes, 0) > 0
    ELSE
        btrim(description) <> '' AND char_length(description) <= 200
        AND num_nonnulls(minutes, overnight_minutes, hourly_cents, overnight_hourly_cents) = 0
    END
)
```

`contracts_amount_agrees_with_hours` held a row with no `hourly_cents` to `added_cents = 0`, which passes `added_cents >= 0`. It held a row with one to `added_cents >= 0` and to the same sum as here.

```sql
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    added_cents >= 0
    AND (hourly_cents IS NULL
         OR abs((amount_cents - added_cents) * 60
                - postpartum_minutes * hourly_cents
                - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60)
)
```
