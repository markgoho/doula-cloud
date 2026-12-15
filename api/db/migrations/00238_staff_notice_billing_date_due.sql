-- +goose Up
-- One more staff_notice_outbox (00138) kind, for #3471: the reminder at 60 and
-- at 14 days before a Certification Statement or a Program enrollment
-- revalidation falls due. subject_id is the practice_memberships id for the
-- former and the program_enrollments id for the latter.
ALTER TYPE staff_notice_kind ADD VALUE 'billing_date_due';

-- +goose Down
DELETE FROM staff_notice_outbox WHERE kind = 'billing_date_due';
ALTER TYPE staff_notice_kind RENAME TO staff_notice_kind_old;
CREATE TYPE staff_notice_kind AS ENUM ('offer_received', 'put_on_engagement', 'visit_reassigned_to', 'visit_reassigned_from', 'taken_off_engagement', 'void_requested', 'void_declined', 'void_granted', 'superbill_issued', 'enrollment_task_assigned');
ALTER TABLE staff_notice_outbox
    ALTER COLUMN kind TYPE staff_notice_kind
    USING kind::text::staff_notice_kind;
DROP TYPE staff_notice_kind_old;
