-- +goose Up
-- #3469, spec #3461: a Practice's Payer enrollments, one row per payer and
-- transaction type, mirroring the clearinghouse's enrollment status. A
-- rejected or canceled row stays as history; Send again is a new row. The
-- webhook has no session, so it opens the clearinghouse_webhook_trusted door
-- to find the Practice an enrollment id belongs to, then scopes itself.
CREATE TABLE payer_enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    payer_id text NOT NULL CHECK (char_length(payer_id) BETWEEN 1 AND 100),
    transaction_type text NOT NULL CHECK (transaction_type IN ('eligibility', 'claim_status', 'claims', 'remittance')),
    enrollment_id text CHECK (enrollment_id IS NULL OR char_length(enrollment_id) BETWEEN 1 AND 255),
    status text NOT NULL CHECK (status IN ('draft', 'clearinghouse_action_required', 'provider_action_required', 'provisioning', 'live', 'rejected', 'canceled')),
    note text NOT NULL DEFAULT '',
    status_since timestamptz NOT NULL,
    live_from date,
    ended_on date,
    requested_by uuid REFERENCES staff (id),
    requested_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX payer_enrollments_one_open
    ON payer_enrollments (practice_id, payer_id, transaction_type)
    WHERE status NOT IN ('rejected', 'canceled');
CREATE INDEX payer_enrollments_enrollment_id ON payer_enrollments (enrollment_id) WHERE enrollment_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON payer_enrollments TO app_runtime;
ALTER TABLE payer_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY payer_enrollments_practice_visibility ON payer_enrollments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY payer_enrollments_webhook ON payer_enrollments FOR SELECT
    USING (current_setting('app.clearinghouse_webhook_trusted', true) = 'true');

-- The clearinghouse's id for the Practice as a provider, registered by the
-- first enrollment and reused by every later one.
CREATE TABLE clearinghouse_providers (
    practice_id uuid PRIMARY KEY REFERENCES practices (id),
    provider_id text NOT NULL CHECK (char_length(provider_id) BETWEEN 1 AND 255)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON clearinghouse_providers TO app_runtime;
ALTER TABLE clearinghouse_providers ENABLE ROW LEVEL SECURITY;
CREATE POLICY clearinghouse_providers_practice_visibility ON clearinghouse_providers
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE clearinghouse_providers;
DROP TABLE payer_enrollments;
