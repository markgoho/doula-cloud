-- +goose Up
-- ADR-0090: how many weeks after a birth each Practice's care usually runs,
-- and one Engagement's own number where it differs. Nothing ends by it.
ALTER TABLE practices ADD COLUMN birth_care_weeks integer NOT NULL DEFAULT 6 CHECK (birth_care_weeks BETWEEN 1 AND 52);
ALTER TABLE practices ADD COLUMN postpartum_care_weeks integer NOT NULL DEFAULT 12 CHECK (postpartum_care_weeks BETWEEN 1 AND 52);
ALTER TABLE engagements ADD COLUMN care_weeks integer CHECK (care_weeks BETWEEN 1 AND 52);

-- +goose Down
ALTER TABLE engagements DROP COLUMN care_weeks;
ALTER TABLE practices DROP COLUMN postpartum_care_weeks;
ALTER TABLE practices DROP COLUMN birth_care_weeks;
