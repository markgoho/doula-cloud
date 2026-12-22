-- +goose Up
-- #3865: the kind of place a Visit happened in, or video or phone with where
-- the Client was. NULL is "nobody said".
ALTER TABLE visits
    ADD COLUMN place text CONSTRAINT visits_place_known CHECK (place IN (
        'home', 'office', 'hospital', 'hospital_not_admitted', 'birth_center', 'elsewhere',
        'video_home', 'video_away', 'phone_home', 'phone_away'));

-- +goose Down
ALTER TABLE visits DROP COLUMN place;
