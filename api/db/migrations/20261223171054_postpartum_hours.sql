-- +goose Up
-- #4282: the postpartum half of a Practice's rate card beyond the one price
-- in practice_rates. No row, or a null column, reads as "not sold".
CREATE TABLE practice_postpartum_hours (
    practice_id            uuid PRIMARY KEY REFERENCES practices (id),
    included_minutes       bigint CHECK (included_minutes > 0),
    hourly_cents           bigint CHECK (hourly_cents > 0),
    overnight_hourly_cents bigint CHECK (overnight_hourly_cents > 0),
    CONSTRAINT practice_postpartum_hours_overnight_needs_hourly
        CHECK (overnight_hourly_cents IS NULL OR hourly_cents IS NOT NULL)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON practice_postpartum_hours TO app_runtime;

ALTER TABLE practice_postpartum_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY practice_postpartum_hours_practice_visibility ON practice_postpartum_hours
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- Hours with no rate are included with a birth. One rate means the Contract
-- does not tell daytime from overnight. The amount check allows a cent for
-- each rate, because carehours.Price is the one place that rounds.
ALTER TABLE contracts
    ADD COLUMN postpartum_minutes     bigint,
    ADD COLUMN overnight_minutes      bigint,
    ADD COLUMN hourly_cents           bigint,
    ADD COLUMN overnight_hourly_cents bigint,
    ADD CONSTRAINT contracts_postpartum_hours_shape CHECK (
        CASE
            WHEN hourly_cents IS NULL THEN
                overnight_minutes IS NULL AND overnight_hourly_cents IS NULL
                AND (postpartum_minutes IS NULL OR postpartum_minutes > 0)
            WHEN overnight_hourly_cents IS NULL THEN
                overnight_minutes IS NULL AND hourly_cents > 0
                AND postpartum_minutes IS NOT NULL AND postpartum_minutes > 0
            ELSE
                hourly_cents > 0 AND overnight_hourly_cents > 0
                AND postpartum_minutes IS NOT NULL AND overnight_minutes IS NOT NULL
                AND postpartum_minutes >= 0 AND overnight_minutes >= 0
                AND postpartum_minutes + overnight_minutes > 0
        END
    ),
    ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
        hourly_cents IS NULL
        OR abs(amount_cents * 60
               - postpartum_minutes * hourly_cents
               - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60
    );

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contracts_count_version() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    NEW.version := OLD.version;
    IF OLD.status = 'sent'
       AND (NEW.prose, NEW.merge_field_values, NEW.amount_cents,
            NEW.postpartum_minutes, NEW.overnight_minutes, NEW.hourly_cents, NEW.overnight_hourly_cents)
           IS DISTINCT FROM
           (OLD.prose, OLD.merge_field_values, OLD.amount_cents,
            OLD.postpartum_minutes, OLD.overnight_minutes, OLD.hourly_cents, OLD.overnight_hourly_cents) THEN
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contracts_count_version() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    NEW.version := OLD.version;
    IF OLD.status = 'sent'
       AND (NEW.prose, NEW.merge_field_values, NEW.amount_cents)
           IS DISTINCT FROM (OLD.prose, OLD.merge_field_values, OLD.amount_cents) THEN
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

ALTER TABLE contracts
    DROP CONSTRAINT contracts_amount_agrees_with_hours,
    DROP CONSTRAINT contracts_postpartum_hours_shape,
    DROP COLUMN overnight_hourly_cents,
    DROP COLUMN hourly_cents,
    DROP COLUMN overnight_minutes,
    DROP COLUMN postpartum_minutes;
DROP TABLE practice_postpartum_hours;
