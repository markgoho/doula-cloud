-- +goose Up
-- #1933: when a write made with no signal was made, by the device's own clock.
-- It is what the device claims, so it never stands in for created_at, which is
-- when the server received it. NULL on every write sent as it was made.
ALTER TABLE activity ADD COLUMN written_on_device_at timestamptz;
ALTER TABLE messages ADD COLUMN written_on_device_at timestamptz;

-- +goose Down
ALTER TABLE messages DROP COLUMN written_on_device_at;
ALTER TABLE activity DROP COLUMN written_on_device_at;
