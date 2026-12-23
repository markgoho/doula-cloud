-- +goose Up
-- #3916: every link the clearinghouse gives on a task, with its label, in the
-- order given. It replaces the one link the two columns could keep.
ALTER TABLE payer_enrollment_tasks ADD COLUMN links jsonb NOT NULL DEFAULT '[]';
ALTER TABLE payer_enrollment_tasks DROP COLUMN form_download_url;
ALTER TABLE payer_enrollment_tasks DROP COLUMN form_document_id;

-- +goose Down
ALTER TABLE payer_enrollment_tasks ADD COLUMN form_document_id text NOT NULL DEFAULT '';
ALTER TABLE payer_enrollment_tasks ADD COLUMN form_download_url text NOT NULL DEFAULT '';
ALTER TABLE payer_enrollment_tasks DROP COLUMN links;
