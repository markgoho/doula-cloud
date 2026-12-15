-- +goose Up
-- #3469, spec #3461: Customer Agreement section 11 makes DoulaCloud tell the
-- clearinghouse when a Practice withdraws its consent. The port has no call
-- for it, so each withdrawal is recorded here, in the withdrawal's own
-- transaction, for the operator to pass on and mark.
CREATE TABLE clearinghouse_consent_withdrawals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    withdrawn_by uuid NOT NULL REFERENCES staff (id),
    withdrawn_at timestamptz NOT NULL,
    clearinghouse_told_at timestamptz
);

GRANT SELECT, INSERT ON clearinghouse_consent_withdrawals TO app_runtime;
ALTER TABLE clearinghouse_consent_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY clearinghouse_consent_withdrawals_practice_visibility ON clearinghouse_consent_withdrawals
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE clearinghouse_consent_withdrawals;
