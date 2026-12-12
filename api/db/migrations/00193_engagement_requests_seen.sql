-- +goose Up
-- #3157: where a Doula last looked at her own Engagement Requests. A decided
-- Request is "new" to her until she has read the Overview's "Your requests"
-- block after it was decided. One instant per Staff member per Practice, so
-- it lives on the Membership; NULL means she has never looked. Reading the
-- block is not an act, so it writes no Activity row.
ALTER TABLE practice_memberships ADD COLUMN requests_seen_through timestamptz;

-- +goose Down
ALTER TABLE practice_memberships DROP COLUMN requests_seen_through;
