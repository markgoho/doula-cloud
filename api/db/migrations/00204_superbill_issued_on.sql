-- +goose Up
-- The day an issued Superbill reads as issued is frozen with it. Issuing sets
-- it in the Practice's zone that day, so a later change of the Practice's
-- timezone leaves the printed date alone. The immutability trigger (00201)
-- already lets the draft-to-issued update write it and refuses any later
-- change, since it is not one of the columns Erasure may blank.
ALTER TABLE superbills ADD COLUMN issued_on date;

-- +goose Down
ALTER TABLE superbills DROP COLUMN issued_on;
