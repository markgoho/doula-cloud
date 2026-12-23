-- +goose Up
-- One email for a payment schedule (#4010): the Invoices the notice is about,
-- invoice_id among them. NULL when it is about invoice_id alone.
ALTER TABLE invoice_notice_outbox
    ADD COLUMN schedule_invoice_ids uuid[],
    ADD CONSTRAINT invoice_notice_outbox_schedule_shape CHECK (
        schedule_invoice_ids IS NULL
        OR (kind = 'raised' AND invoice_id = ANY (schedule_invoice_ids))
    );

-- +goose Down
ALTER TABLE invoice_notice_outbox
    DROP CONSTRAINT invoice_notice_outbox_schedule_shape,
    DROP COLUMN schedule_invoice_ids;
