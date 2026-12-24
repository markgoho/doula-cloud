-- +goose Up
-- #4396: where each sweep of stored objects (storedobject.Sweeper) goes on
-- from, so that one run reads one page of the bucket. next_path is the last
-- path the run before read, or '' to start again from the first.
CREATE TABLE stored_object_sweeps (
    prefix text PRIMARY KEY,
    next_path text NOT NULL DEFAULT ''
);

GRANT SELECT, INSERT, UPDATE ON stored_object_sweeps TO app_runtime;
ALTER TABLE stored_object_sweeps ENABLE ROW LEVEL SECURITY;
CREATE POLICY stored_object_sweeps_worker ON stored_object_sweeps
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

-- +goose Down
DROP TABLE stored_object_sweeps;
