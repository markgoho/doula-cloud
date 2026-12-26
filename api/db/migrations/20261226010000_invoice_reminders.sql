-- +goose Up
-- #3299: the reminders a person sets with an Invoice, 3 days before its due
-- day and 3 days after. The day is counted from invoices.due_at in the
-- Practice's zone, so no date is stored twice. handled_at is when the drain
-- dealt with one; outbox_id is the mail it queued, and is null where it sent
-- none. stopped_at is set where recording a birth turned one off.
CREATE TYPE invoice_reminder_timing AS ENUM ('before', 'after');

CREATE TABLE invoice_reminders (
    invoice_id      uuid NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
    timing          invoice_reminder_timing NOT NULL,
    practice_id     uuid NOT NULL REFERENCES practices (id),
    is_on           boolean NOT NULL,
    set_by_staff_id uuid NOT NULL REFERENCES staff (id),
    set_at          timestamptz NOT NULL,
    stopped_at      timestamptz,
    handled_at      timestamptz,
    outbox_id       uuid REFERENCES invoice_notice_outbox (id) ON DELETE SET NULL,
    PRIMARY KEY (invoice_id, timing),
    CONSTRAINT invoice_reminders_stopped_is_off CHECK (stopped_at IS NULL OR NOT is_on),
    CONSTRAINT invoice_reminders_sent_is_handled CHECK (outbox_id IS NULL OR handled_at IS NOT NULL)
);

CREATE INDEX invoice_reminders_to_come ON invoice_reminders (practice_id) WHERE is_on AND handled_at IS NULL;
CREATE INDEX invoice_reminders_outbox ON invoice_reminders (outbox_id);

GRANT SELECT, INSERT, UPDATE ON invoice_reminders TO app_runtime;

ALTER TABLE invoice_reminders ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY invoice_reminders_practice_visibility ON invoice_reminders
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
-- +goose StatementEnd

-- The drain's worker has no Practice session; this is the door 00209 opened
-- on invoices.
-- +goose StatementBegin
CREATE POLICY invoice_reminders_notification_worker ON invoice_reminders
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY invoice_reminders_notification_worker_handles ON invoice_reminders
    FOR UPDATE
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- What the Practice chose the last time it sent an Invoice, which the next
-- one starts from.
ALTER TABLE practices
    ADD COLUMN invoice_reminds_before boolean NOT NULL DEFAULT false,
    ADD COLUMN invoice_reminds_after boolean NOT NULL DEFAULT false;

-- Two reminders that fall on one day are one mail, as a payment schedule's
-- new Invoices are.
ALTER TABLE invoice_notice_outbox DROP CONSTRAINT invoice_notice_outbox_schedule_shape;
ALTER TABLE invoice_notice_outbox ADD CONSTRAINT invoice_notice_outbox_schedule_shape CHECK (
    schedule_invoice_ids IS NULL
    OR (kind IN ('raised', 'reminder') AND invoice_id = ANY (schedule_invoice_ids))
);

-- +goose Down
UPDATE invoice_notice_outbox SET schedule_invoice_ids = NULL WHERE kind = 'reminder';
ALTER TABLE invoice_notice_outbox DROP CONSTRAINT invoice_notice_outbox_schedule_shape;
ALTER TABLE invoice_notice_outbox ADD CONSTRAINT invoice_notice_outbox_schedule_shape CHECK (
    schedule_invoice_ids IS NULL
    OR (kind = 'raised' AND invoice_id = ANY (schedule_invoice_ids))
);
ALTER TABLE practices DROP COLUMN invoice_reminds_before, DROP COLUMN invoice_reminds_after;
DROP TABLE invoice_reminders;
DROP TYPE invoice_reminder_timing;
