-- +goose Up
-- #3608: a Staff member records that someone replied to a waiting
-- Consultation Request. The request keeps waiting: the 90-day deletion is
-- fixed by the sender's own act of sending (ADR-0070) and a reply does not
-- move it, so this is a mark beside the state, not a state of its own.
--
-- Both columns are set together or neither is. The mark is cleared by taking
-- it back, and kept when the request is added, dismissed or expires, which
-- say what became of it; it names a Staff member and holds no detail the
-- sender gave.
ALTER TABLE consultation_requests
    ADD COLUMN replied_at timestamptz;

ALTER TABLE consultation_requests
    ADD COLUMN replied_by_staff_id uuid REFERENCES staff (id);

ALTER TABLE consultation_requests
    ADD CONSTRAINT consultation_requests_reply_shape
        CHECK ((replied_at IS NULL) = (replied_by_staff_id IS NULL));

-- +goose Down
ALTER TABLE consultation_requests
    DROP CONSTRAINT consultation_requests_reply_shape,
    DROP COLUMN replied_by_staff_id,
    DROP COLUMN replied_at;
