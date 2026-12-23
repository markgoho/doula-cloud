-- +goose Up
-- #3864: why a Claim past the payer's filing window is late, as its sender
-- stated it (requested_by, created_at): the payer's reason code and the day
-- that delay ended. Both are null on a Claim sent in time.
ALTER TABLE claim_submissions
    ADD COLUMN delay_reason text,
    ADD COLUMN delay_ended_on date,
    ADD CONSTRAINT claim_submissions_delay_shape CHECK ((delay_reason IS NULL) = (delay_ended_on IS NULL));

-- +goose Down
ALTER TABLE claim_submissions DROP CONSTRAINT claim_submissions_delay_shape, DROP COLUMN delay_ended_on, DROP COLUMN delay_reason;
