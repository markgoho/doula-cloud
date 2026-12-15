-- +goose Up
-- #3475 (spec #3461, #3383): what the payer paid on a Claim version, from a
-- remittance (835). trace_number is the 835's check or EFT trace number: the
-- deposit a payment belongs to, which #3477 groups by, and the key that makes a
-- redelivery a duplicate (one payment per Practice, trace number and version).
-- A payer's reversal comes back as another remittance with its own trace
-- number and a negative amount, so a version's paid amount is the sum of its
-- payments.
--
-- Matching is by patient control number to a version, then line by line: a
-- payment line names the claim line its control number matched, or none when
-- the payer returned a line DoulaCloud did not send. Adjustment and remark
-- codes are kept as the payer sent them; the plain words are read from the
-- rates file when the Claim is read, so a new translation reaches old claims.
CREATE TABLE claim_payments (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id        uuid NOT NULL REFERENCES practices (id),
    claim_id           uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id         uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    file_id            uuid NOT NULL REFERENCES claim_files (id),
    trace_number       text NOT NULL,
    payer_name         text NOT NULL DEFAULT '',
    paid_on            date,
    payer_claim_number text,
    status_code        text NOT NULL DEFAULT '',
    paid_cents         bigint NOT NULL,
    adjustments        jsonb NOT NULL DEFAULT '[]',
    remark_codes       jsonb NOT NULL DEFAULT '[]',
    received_at        timestamptz NOT NULL,
    UNIQUE (practice_id, trace_number, version_id)
);

CREATE INDEX claim_payments_by_version ON claim_payments (version_id, received_at);
CREATE INDEX claim_payments_by_deposit ON claim_payments (practice_id, trace_number);

CREATE TABLE claim_payment_lines (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    payment_id     uuid NOT NULL REFERENCES claim_payments (id) ON DELETE CASCADE,
    line_id        uuid REFERENCES claim_lines (id) ON DELETE SET NULL,
    control_number text NOT NULL,
    paid_cents     bigint NOT NULL,
    adjustments    jsonb NOT NULL DEFAULT '[]',
    remark_codes   jsonb NOT NULL DEFAULT '[]'
);

CREATE INDEX claim_payment_lines_by_payment ON claim_payment_lines (payment_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON claim_payments, claim_payment_lines TO app_runtime;

ALTER TABLE claim_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_payment_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY claim_payments_practice_visibility ON claim_payments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_payment_lines_practice_visibility ON claim_payment_lines
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE claim_payment_lines;
DROP TABLE claim_payments;
