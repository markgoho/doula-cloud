-- +goose Up
-- One more staff_notice_outbox (00138) kind, for #3396: each Doula named on
-- a line of a Superbill that was just issued is told. subject_id is the
-- superbills id.
ALTER TYPE staff_notice_kind ADD VALUE 'superbill_issued';

-- The worker asks, before it sends, whether the Superbill is still issued
-- and which Engagement it is on, for the link. Its transaction sets no
-- app.current_practice_id, so the practice-tier policy shows it no
-- Superbill; this is the notification_worker_trusted door 00139 opened on
-- engagement_attachments.
-- +goose StatementBegin
CREATE POLICY superbills_notification_worker ON superbills
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose Down
DROP POLICY superbills_notification_worker ON superbills;
DELETE FROM staff_notice_outbox WHERE kind = 'superbill_issued';
ALTER TYPE staff_notice_kind RENAME TO staff_notice_kind_old;
CREATE TYPE staff_notice_kind AS ENUM ('offer_received', 'put_on_engagement', 'visit_reassigned_to', 'visit_reassigned_from', 'taken_off_engagement', 'void_requested', 'void_declined', 'void_granted');
ALTER TABLE staff_notice_outbox
    ALTER COLUMN kind TYPE staff_notice_kind
    USING kind::text::staff_notice_kind;
DROP TYPE staff_notice_kind_old;
