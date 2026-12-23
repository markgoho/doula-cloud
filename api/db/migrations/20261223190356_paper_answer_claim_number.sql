-- +goose Up
-- #4274: a paper remittance prints the payer's number for a paid claim, which a
-- correction and a withdrawal have to name. It is typed with the payment, and
-- kept here because the payer never sent it to DoulaCloud.
ALTER TABLE claim_payer_answers
    ADD COLUMN payer_claim_number text;

ALTER TABLE claim_payer_answers ADD CONSTRAINT claim_payer_answers_number_check
    CHECK (payer_claim_number IS NULL OR (given_by = 'paper' AND answer = 'paid'));

-- +goose Down
ALTER TABLE claim_payer_answers DROP COLUMN payer_claim_number;
