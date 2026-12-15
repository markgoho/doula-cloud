-- +goose Up
-- #3471, spec #3461 (ADR-0043): the law sets a Certification Statement's
-- renewal and a Program enrollment's revalidation, so each gets one reminder
-- at 60 days and one at 14, to the doula and the Practice's Owners and
-- Admins. This ledger is what makes each go once: a row per date, window and
-- person, written in the same transaction that queues the notice. A date
-- someone changes is a new due_on, so it earns its own reminders. No RLS, as
-- every outbox table: only the drain's worker reads or writes it.
CREATE TABLE billing_date_reminders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    source text NOT NULL CHECK (source IN ('certification_statement', 'revalidation')),
    subject_id uuid NOT NULL,
    due_on date NOT NULL,
    lead_days int NOT NULL CHECK (lead_days IN (60, 14)),
    recipient_staff_id uuid NOT NULL REFERENCES staff (id),
    queued_at timestamptz NOT NULL,
    UNIQUE (source, subject_id, due_on, lead_days, recipient_staff_id)
);

GRANT SELECT, INSERT ON billing_date_reminders TO app_runtime;

-- The drain's worker has no Practice session, so it reads revalidation
-- dates through the door 00033 opened on memberships.
CREATE POLICY program_enrollments_notification_worker ON program_enrollments
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

-- +goose Down
DROP POLICY program_enrollments_notification_worker ON program_enrollments;
DROP TABLE billing_date_reminders;
