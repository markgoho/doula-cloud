-- +goose Up
-- #4234: the answer to a Claim mailed on paper can come on a paper remittance
-- that never reaches DoulaCloud. A Staff member types it beside the answers
-- typed from a call, because the payer never sent this one either. It never
-- becomes a claim_payments row, and it stands until the payer sends an answer.
ALTER TABLE claim_payer_answers
    ADD COLUMN given_by text NOT NULL DEFAULT 'phone',
    ADD COLUMN paid_cents bigint,
    ADD COLUMN denial_reason text;

ALTER TABLE claim_payer_answers DROP CONSTRAINT claim_payer_answers_answer_check;
ALTER TABLE claim_payer_answers ADD CONSTRAINT claim_payer_answers_answer_check CHECK (
    (given_by = 'phone' AND answer IN ('denied', 'paid_at_zero') AND paid_cents IS NULL AND denial_reason IS NULL)
    OR (given_by = 'paper' AND spoke_to IS NULL AND call_reference IS NULL
        AND ((answer = 'paid' AND COALESCE(paid_cents, 0) > 0 AND denial_reason IS NULL)
             OR (answer = 'denied' AND paid_cents IS NULL)
             OR (answer = 'denied_too_late' AND paid_cents IS NULL AND denial_reason IS NULL))));

GRANT UPDATE (denial_reason) ON claim_payer_answers TO app_runtime;

-- +goose Down
REVOKE UPDATE (denial_reason) ON claim_payer_answers FROM app_runtime;
DELETE FROM claim_payer_answers WHERE given_by = 'paper';
ALTER TABLE claim_payer_answers DROP CONSTRAINT claim_payer_answers_answer_check;
ALTER TABLE claim_payer_answers DROP COLUMN given_by, DROP COLUMN paid_cents, DROP COLUMN denial_reason;
ALTER TABLE claim_payer_answers ADD CONSTRAINT claim_payer_answers_answer_check CHECK (answer IN ('denied', 'paid_at_zero'));
