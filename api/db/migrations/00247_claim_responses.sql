-- +goose Up
-- #3475 (spec #3461, #3383): what comes back for a Claim. Every file the
-- clearinghouse returns is kept for the record (claim_files), whether it
-- arrived by webhook (an acknowledgment or a remittance, received_by null:
-- DoulaCloud received it) or because a Staff member pressed Check status
-- (kind status, received_by is who asked). A file holds DoulaCloud's reading
-- of it; raw is the response as received and is null when the file also
-- named claims of other Practices or claims no Practice holds, so one
-- Practice never keeps another's. How long files are kept is #3479's.
--
-- claim_acknowledgments is the payer's acceptance or rejection of one version,
-- matched by its patient control number. claim_status_checks is each answer to
-- "Check status", with who asked and when. The newest of each is what the
-- Claim's status reads.
--
-- No Client identity lives here beyond what a payer returns about a claim: the
-- payer's own words about it and its own claim number, which a correction
-- needs (#3476).
CREATE TABLE claim_files (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    kind           text NOT NULL CHECK (kind IN ('acknowledgment', 'remittance', 'status')),
    transaction_id text,
    received_at    timestamptz NOT NULL,
    received_by    uuid REFERENCES staff (id),
    contents       jsonb NOT NULL,
    raw            bytea,
    CONSTRAINT claim_files_status_has_who CHECK ((kind = 'status') = (received_by IS NOT NULL)),
    CONSTRAINT claim_files_delivered_has_transaction CHECK ((kind = 'status') = (transaction_id IS NULL))
);

CREATE UNIQUE INDEX claim_files_one_per_transaction ON claim_files (practice_id, kind, transaction_id) WHERE transaction_id IS NOT NULL;

CREATE TABLE claim_acknowledgments (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id        uuid NOT NULL REFERENCES practices (id),
    claim_id           uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id         uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    file_id            uuid NOT NULL REFERENCES claim_files (id),
    accepted           boolean NOT NULL,
    payer_claim_number text,
    messages           jsonb NOT NULL DEFAULT '[]',
    received_at        timestamptz NOT NULL
);

CREATE INDEX claim_acknowledgments_by_version ON claim_acknowledgments (version_id, received_at DESC);

CREATE TABLE claim_status_checks (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    claim_id       uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id     uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    file_id        uuid NOT NULL REFERENCES claim_files (id),
    checked_by     uuid NOT NULL REFERENCES staff (id),
    checked_at     timestamptz NOT NULL,
    found          boolean NOT NULL,
    category_code  text,
    status_code    text,
    category       text,
    status         text,
    effective_date date,
    paid_cents     bigint,
    check_number   text
);

CREATE INDEX claim_status_checks_by_version ON claim_status_checks (version_id, checked_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON claim_files, claim_acknowledgments, claim_status_checks TO app_runtime;

ALTER TABLE claim_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_acknowledgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_status_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY claim_files_practice_visibility ON claim_files
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_acknowledgments_practice_visibility ON claim_acknowledgments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_status_checks_practice_visibility ON claim_status_checks
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE claim_status_checks;
DROP TABLE claim_acknowledgments;
DROP TABLE claim_files;
