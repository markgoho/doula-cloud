-- +goose Up
-- #4294: the time of day, in the Practice's timezone, one on-call day ends
-- and the next begins. on_call_stretches stays plain dates.
ALTER TABLE practices ADD COLUMN on_call_changes_at time NOT NULL DEFAULT '08:00';

-- +goose Down
ALTER TABLE practices DROP COLUMN on_call_changes_at;
