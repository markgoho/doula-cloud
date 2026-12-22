-- +goose Up
-- #3870: what a person said a Visit was, where the dates do not settle it. NULL
-- is "nobody said", and the type is derived from the times.
ALTER TABLE visits
    ADD COLUMN recorded_type text CONSTRAINT visits_recorded_type_known CHECK (recorded_type IN ('prenatal', 'birth', 'postpartum')),
    DROP CONSTRAINT visits_duration_minutes_range,
    ADD CONSTRAINT visits_duration_minutes_range CHECK (duration_minutes BETWEEN 1 AND 4320);

-- +goose Down
UPDATE visits SET duration_minutes = 1440 WHERE duration_minutes > 1440;
ALTER TABLE visits
    DROP CONSTRAINT visits_duration_minutes_range,
    ADD CONSTRAINT visits_duration_minutes_range CHECK (duration_minutes BETWEEN 1 AND 1440),
    DROP COLUMN recorded_type;
