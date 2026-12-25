-- +goose Up
-- #3299: every Invoice read asks when its Client was last reminded of it, and
-- whether that Client was emailed about an Invoice today.
CREATE INDEX invoice_notice_outbox_invoice ON invoice_notice_outbox (invoice_id, created_at);

-- +goose Down
DROP INDEX invoice_notice_outbox_invoice;
