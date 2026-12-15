-- +goose Up
-- One more staff_notice_outbox (00138) kind, for #3470: the person an
-- enrollment task is assigned to is told something needs her. subject_id is
-- the payer_enrollment_tasks id.
ALTER TYPE staff_notice_kind ADD VALUE 'enrollment_task_assigned';

-- +goose Down
DELETE FROM staff_notice_outbox WHERE kind = 'enrollment_task_assigned';
ALTER TYPE staff_notice_kind RENAME TO staff_notice_kind_old;
CREATE TYPE staff_notice_kind AS ENUM ('offer_received', 'put_on_engagement', 'visit_reassigned_to', 'visit_reassigned_from', 'taken_off_engagement', 'void_requested', 'void_declined', 'void_granted', 'superbill_issued');
ALTER TABLE staff_notice_outbox
    ALTER COLUMN kind TYPE staff_notice_kind
    USING kind::text::staff_notice_kind;
DROP TYPE staff_notice_kind_old;
