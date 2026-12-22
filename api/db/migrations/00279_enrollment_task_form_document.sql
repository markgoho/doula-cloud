-- +goose Up
-- #3860: the form a task asks for, when the clearinghouse holds it and only
-- answers a call that carries DoulaCloud's key.
ALTER TABLE payer_enrollment_tasks ADD COLUMN form_document_id text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE payer_enrollment_tasks DROP COLUMN form_document_id;
