-- +goose Up
-- #4328: a Superbill can print the hours of its postpartum lines, the signed
-- Contract's hourly rate, and the date of the birth. The two include_ columns
-- are the choices, off until someone makes them. The rest is filled at issue
-- and is there only when the document prints it. A total of hours has no
-- column: it is the sum of visit_minutes over the lines. 00201's triggers
-- compare whole rows, so all of it is immutable once issued.
ALTER TABLE superbills
    ADD COLUMN include_hours boolean NOT NULL DEFAULT false,
    ADD COLUMN contract_hourly_cents bigint,
    ADD COLUMN contract_overnight_hourly_cents bigint,
    ADD COLUMN include_birth_date boolean NOT NULL DEFAULT false,
    ADD COLUMN birth_date date,
    ADD CONSTRAINT superbills_rate_only_with_hours
        CHECK (contract_hourly_cents IS NULL OR (include_hours AND status <> 'draft')),
    ADD CONSTRAINT superbills_overnight_rate_beside_hourly
        CHECK (contract_overnight_hourly_cents IS NULL OR contract_hourly_cents IS NOT NULL),
    ADD CONSTRAINT superbills_birth_date_frozen_when_chosen
        CHECK ((birth_date IS NOT NULL) = (include_birth_date AND status <> 'draft'));

-- visit_minutes is the recorded length of the line's Visit, and never the
-- minutes column, which a person types to work out units. visit_overnight is
-- NULL where the Contract does not tell daytime from overnight.
ALTER TABLE superbill_lines
    ADD COLUMN visit_minutes bigint,
    ADD COLUMN visit_overnight boolean,
    ADD CONSTRAINT superbill_lines_visit_minutes_on_postpartum
        CHECK (visit_minutes IS NULL OR (visit_minutes > 0 AND service_type = 'postpartum')),
    ADD CONSTRAINT superbill_lines_overnight_has_minutes
        CHECK (visit_overnight IS NULL OR visit_minutes IS NOT NULL);

-- +goose Down
ALTER TABLE superbill_lines
    DROP CONSTRAINT superbill_lines_overnight_has_minutes,
    DROP CONSTRAINT superbill_lines_visit_minutes_on_postpartum,
    DROP COLUMN visit_overnight,
    DROP COLUMN visit_minutes;
ALTER TABLE superbills
    DROP CONSTRAINT superbills_birth_date_frozen_when_chosen,
    DROP CONSTRAINT superbills_overnight_rate_beside_hourly,
    DROP CONSTRAINT superbills_rate_only_with_hours,
    DROP COLUMN birth_date,
    DROP COLUMN include_birth_date,
    DROP COLUMN contract_overnight_hourly_cents,
    DROP COLUMN contract_hourly_cents,
    DROP COLUMN include_hours;
