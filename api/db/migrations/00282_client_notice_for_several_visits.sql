-- +goose Up
-- #3936: Staff add several Visits in one act, and the Client gets one
-- Notification for the set. The notice of an added Visit already lives in
-- visit_request_notice_outbox (00271), about the Visit Request it answered. A
-- row is now about one of two things: that request, or a set of Visits on one
-- Engagement. visit_ids is what the worker rechecks before it sends, so a
-- Visit taken back meanwhile is not announced.
ALTER TABLE visit_request_notice_outbox
    ALTER COLUMN request_id DROP NOT NULL,
    ADD COLUMN engagement_id uuid REFERENCES engagements (id),
    ADD COLUMN visit_ids uuid[],
    ADD CONSTRAINT visit_request_notice_outbox_one_subject CHECK (
        (request_id IS NOT NULL AND engagement_id IS NULL AND visit_ids IS NULL)
        OR (request_id IS NULL AND engagement_id IS NOT NULL AND visit_ids IS NOT NULL AND cardinality(visit_ids) > 0)
    );

-- +goose Down
DELETE FROM visit_request_notice_outbox WHERE request_id IS NULL;
ALTER TABLE visit_request_notice_outbox
    DROP CONSTRAINT visit_request_notice_outbox_one_subject,
    DROP COLUMN visit_ids,
    DROP COLUMN engagement_id,
    ALTER COLUMN request_id SET NOT NULL;
