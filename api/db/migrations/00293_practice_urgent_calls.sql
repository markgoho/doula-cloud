-- +goose Up
-- #3933: the number a Practice's Clients call for anything urgent, and the
-- Practice's own short line on when. Set together or not at all.
ALTER TABLE practices
    ADD COLUMN urgent_call_phone text,
    ADD COLUMN urgent_call_line  text,
    ADD CONSTRAINT practices_urgent_call_both_or_neither
        CHECK ((urgent_call_phone IS NULL) = (urgent_call_line IS NULL));

-- +goose Down
ALTER TABLE practices
    DROP CONSTRAINT practices_urgent_call_both_or_neither,
    DROP COLUMN urgent_call_line,
    DROP COLUMN urgent_call_phone;
