-- +goose Up
-- #4357: the on-call Staff notice. Its subject is the engagements row.
ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'on_call';

ALTER TABLE staff_notice_outbox ADD COLUMN on_call_added boolean NOT NULL DEFAULT false;
ALTER TABLE staff_notice_outbox ADD COLUMN on_call_gap_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE staff_notice_outbox ADD COLUMN on_call_days_before jsonb;

-- +goose StatementBegin
CREATE POLICY on_call_stretches_notification_worker ON on_call_stretches
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose Down
DROP POLICY on_call_stretches_notification_worker ON on_call_stretches;
ALTER TABLE staff_notice_outbox DROP COLUMN on_call_days_before;
ALTER TABLE staff_notice_outbox DROP COLUMN on_call_gap_ids;
ALTER TABLE staff_notice_outbox DROP COLUMN on_call_added;
