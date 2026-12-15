-- +goose Up
-- #3472: when a Visit began and how long it lasted, as given by whoever
-- records it. New York requires both on the doula's record (#3461). Both
-- nullable with no DEFAULT: NULL is "not recorded". They are written
-- separately and offline, so neither forces the other. duration_minutes is
-- stored as given, in whole minutes; a minimum for a claim is #3473's rule,
-- not this column's. No RLS change: visits_practice_visibility is
-- column-agnostic.
ALTER TABLE visits
    ADD COLUMN started_at timestamptz,
    ADD COLUMN duration_minutes integer CONSTRAINT visits_duration_minutes_range CHECK (duration_minutes BETWEEN 1 AND 1440);

-- +goose Down
ALTER TABLE visits DROP COLUMN duration_minutes, DROP COLUMN started_at;
