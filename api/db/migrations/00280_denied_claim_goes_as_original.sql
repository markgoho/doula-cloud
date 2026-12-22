-- +goose Up
-- #3863: a denied Claim goes again as an original (frequency code 1), which
-- names the version it follows and carries no payer claim number. A
-- correction (7) and a void (8) still need both.
ALTER TABLE claim_versions DROP CONSTRAINT claim_versions_resubmission_names_original;
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_resubmission_names_original CHECK (
        (frequency_code = '1' AND payer_claim_number IS NULL)
        OR (frequency_code <> '1' AND corrects_version_id IS NOT NULL AND payer_claim_number IS NOT NULL));

-- A payer that reprices a Claim returns two entries for it in one remittance,
-- a reversal (claim status 22) and the new payment, under one patient control
-- number and one trace number. Both are kept.
ALTER TABLE claim_payments DROP CONSTRAINT claim_payments_practice_id_trace_number_version_id_key;
ALTER TABLE claim_payments
    ADD CONSTRAINT claim_payments_once_per_remittance UNIQUE (practice_id, trace_number, version_id, status_code);

-- +goose Down
ALTER TABLE claim_payments DROP CONSTRAINT claim_payments_once_per_remittance;
ALTER TABLE claim_payments
    ADD CONSTRAINT claim_payments_practice_id_trace_number_version_id_key UNIQUE (practice_id, trace_number, version_id);
ALTER TABLE claim_versions DROP CONSTRAINT claim_versions_resubmission_names_original;
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_resubmission_names_original CHECK (
        (frequency_code = '1') = (corrects_version_id IS NULL AND payer_claim_number IS NULL)
        AND (frequency_code = '1' OR (corrects_version_id IS NOT NULL AND payer_claim_number IS NOT NULL)));
