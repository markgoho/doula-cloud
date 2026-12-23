-- +goose Up
-- #4119: completed care's Doulas are read from ended Attachments, which no
-- index held: engagement_attachments_one_open is partial on state <> 'ended',
-- so each Contract's names scanned the whole table.
CREATE INDEX engagement_attachments_engagement_staff_idx ON engagement_attachments (engagement_id, staff_id);

-- +goose Down
DROP INDEX engagement_attachments_engagement_staff_idx;
