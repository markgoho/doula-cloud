-- +goose Up
-- A set of one Visit is also how the Client is told that a Visit still to
-- come was moved, or its day cleared (#4757).
ALTER TABLE visit_request_notice_outbox ADD COLUMN is_change boolean NOT NULL DEFAULT false;

-- +goose Down
DELETE FROM visit_request_notice_outbox WHERE is_change;
ALTER TABLE visit_request_notice_outbox DROP COLUMN is_change;
