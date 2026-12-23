-- +goose Up
-- #4367: the family picked a Doula, or the Doula they picked dropped out,
-- told to each Owner and Admin. Its subject is the family_picks row.
ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'family_pick_waiting';

-- +goose Down
