-- +goose Up
-- The care this Portal Account opened last, so "Your care" can put it first
-- and mark it where the account reaches several. On the account rather than the
-- device: a Client opens her emailed sign-in link on whichever one is at hand.
-- No foreign key: a login reaches Clients at several Practices and is part of
-- no one Client's record, and an id whose Engagement is gone marks nothing.
ALTER TABLE portal_accounts ADD COLUMN last_engagement_id uuid;

-- portal_accounts_self_update (00079) already holds the write to her own row.
GRANT UPDATE (last_engagement_id) ON portal_accounts TO app_runtime;

-- +goose Down
ALTER TABLE portal_accounts DROP COLUMN last_engagement_id;
