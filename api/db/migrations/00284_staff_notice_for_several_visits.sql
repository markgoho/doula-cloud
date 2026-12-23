-- +goose Up
-- #4051: a notice about several Visits put on one Doula at once names all of
-- them, so the worker can send it about the soonest that is still theirs and
-- still to come. NULL on every other notice.
ALTER TABLE staff_notice_outbox ADD COLUMN visit_ids uuid[];

-- +goose Down
ALTER TABLE staff_notice_outbox DROP COLUMN visit_ids;
