-- +goose Up
-- The worker asks, before it sends, whether the task is still open and
-- still hers. Its transaction sets no app.current_practice_id, so the
-- practice-tier policy shows it no task; this is the
-- notification_worker_trusted door 00202 opened on superbills.
-- +goose StatementBegin
CREATE POLICY payer_enrollment_tasks_notification_worker ON payer_enrollment_tasks
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose Down
DROP POLICY payer_enrollment_tasks_notification_worker ON payer_enrollment_tasks;
