-- +goose Up
-- #4447: the files the store refuses to delete, which each sweep of stored
-- objects (storedobject.Sweeper) skips. It keeps one row for each until the
-- file is gone or a row names it, so that it is reported once a day.
CREATE TABLE refused_stored_objects (
    path text PRIMARY KEY,
    prefix text NOT NULL,
    refused_since timestamptz NOT NULL,
    reported_at timestamptz NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON refused_stored_objects TO app_runtime;
ALTER TABLE refused_stored_objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY refused_stored_objects_worker ON refused_stored_objects
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

-- +goose Down
DROP TABLE refused_stored_objects;
