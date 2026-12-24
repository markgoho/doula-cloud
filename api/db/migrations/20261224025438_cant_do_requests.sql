-- +goose Up
-- #4358: a Doula on an Engagement says "I can't do this one". It asks the
-- Practice and moves nothing: the Attachment stays until an Owner or an Admin
-- removes the Doula.
CREATE TYPE cant_do_request_status AS ENUM ('open', 'taken_back', 'kept_on', 'removed', 'closed');

CREATE TABLE cant_do_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id   uuid NOT NULL REFERENCES practices (id),
    engagement_id uuid NOT NULL REFERENCES engagements (id),
    staff_id      uuid NOT NULL REFERENCES staff (id),
    -- Emptied when the Client is erased, so no CHECK may require it.
    reason        text CHECK (char_length(reason) <= 500),
    status        cant_do_request_status NOT NULL DEFAULT 'open',
    created_at    timestamptz NOT NULL,
    decided_by    uuid REFERENCES staff (id),
    decided_at    timestamptz,
    CHECK ((status = 'open') = (decided_at IS NULL)),
    CHECK ((decided_at IS NULL) = (decided_by IS NULL))
);

CREATE UNIQUE INDEX cant_do_requests_one_open
    ON cant_do_requests (engagement_id, staff_id)
    WHERE status = 'open';

CREATE INDEX cant_do_requests_practice_open
    ON cant_do_requests (practice_id, created_at)
    WHERE status = 'open';

GRANT SELECT, INSERT, UPDATE ON cant_do_requests TO app_runtime;

ALTER TABLE cant_do_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY cant_do_requests_practice_visibility ON cant_do_requests
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY cant_do_requests_notification_worker ON cant_do_requests
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'cant_do_asked';
ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'cant_do_kept_on';

-- +goose Down
DROP TABLE cant_do_requests;
DROP TYPE cant_do_request_status;
