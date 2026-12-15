-- +goose Up
-- #3469, spec #3461: the tasks the clearinghouse reports on an enrollment.
-- Stored here so #3470's task screen and signed-PDF upload build on them;
-- nothing in #3469 acts on one.
CREATE TABLE payer_enrollment_tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    enrollment_id text NOT NULL CHECK (char_length(enrollment_id) BETWEEN 1 AND 255),
    task_id text NOT NULL CHECK (char_length(task_id) BETWEEN 1 AND 255),
    responsible_party text NOT NULL CHECK (responsible_party IN ('provider', 'clearinghouse')),
    instructions text NOT NULL DEFAULT '',
    fields jsonb NOT NULL DEFAULT '[]',
    form_download_url text NOT NULL DEFAULT '',
    requested_document text NOT NULL DEFAULT '',
    complete boolean NOT NULL DEFAULT false,
    first_seen_at timestamptz NOT NULL,
    completed_at timestamptz,
    UNIQUE (practice_id, task_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON payer_enrollment_tasks TO app_runtime;
ALTER TABLE payer_enrollment_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY payer_enrollment_tasks_practice_visibility ON payer_enrollment_tasks
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE payer_enrollment_tasks;
