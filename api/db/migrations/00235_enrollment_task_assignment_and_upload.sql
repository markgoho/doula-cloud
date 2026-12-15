-- +goose Up
-- #3470, spec #3461: who an enrollment task waits on, and the signed copy
-- that was uploaded for it. assigned_to is the doula whose signature the
-- form needs or the Owner; the object store holds the signed PDF.
ALTER TABLE payer_enrollment_tasks
    ADD COLUMN assigned_to uuid REFERENCES staff (id),
    ADD COLUMN assigned_at timestamptz,
    ADD COLUMN signed_copy_path text,
    ADD COLUMN signed_copy_name text,
    ADD COLUMN document_id text,
    ADD COLUMN uploaded_by uuid REFERENCES staff (id),
    ADD COLUMN uploaded_at timestamptz;

CREATE INDEX payer_enrollment_tasks_assignee ON payer_enrollment_tasks (practice_id, assigned_to);

-- +goose Down
DROP INDEX payer_enrollment_tasks_assignee;
ALTER TABLE payer_enrollment_tasks
    DROP COLUMN assigned_to,
    DROP COLUMN assigned_at,
    DROP COLUMN signed_copy_path,
    DROP COLUMN signed_copy_name,
    DROP COLUMN document_id,
    DROP COLUMN uploaded_by,
    DROP COLUMN uploaded_at;
