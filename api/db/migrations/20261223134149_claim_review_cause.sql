-- +goose Up
-- #4041: a Claim past the payer's final window goes only for the denial its
-- review needs, with the cause the sender stated. delay_ended_on is then that
-- cause's date.
ALTER TABLE claim_submissions ADD COLUMN review_cause text;
ALTER TABLE claim_paper_filings ADD COLUMN review_cause text;

-- +goose Down
ALTER TABLE claim_paper_filings DROP COLUMN review_cause;
ALTER TABLE claim_submissions DROP COLUMN review_cause;
