-- +goose Up
-- #1401 (ADR-0048): what an Owner said they are moving to when they started
-- the Deletion. It lives and goes with the request's other facts, so it is
-- there after finalization and gone after a restore. The founder reads it by
-- hand; no route returns it.
ALTER TABLE practices ADD COLUMN deletion_moving_to text;

-- +goose Down
ALTER TABLE practices DROP COLUMN deletion_moving_to;
