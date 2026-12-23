-- +goose Up
-- #3917: each answer the public NPI registry gave about a Practice's billing
-- NPI before a payer enrollment, who asked, and who went on where the answer
-- differed or never came. billing_name and expected_kind are what was on file
-- at that moment, so a check stops counting once either changes.
CREATE TABLE npi_registry_checks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    npi text NOT NULL,
    billing_name text NOT NULL,
    expected_kind text NOT NULL CHECK (expected_kind IN ('', 'NPI-1', 'NPI-2')),
    status text NOT NULL CHECK (status IN ('active', 'deactivated', 'not_listed', 'unavailable')),
    registry_name text NOT NULL,
    registry_kind text NOT NULL,
    name_differs boolean NOT NULL,
    kind_differs boolean NOT NULL,
    checked_by uuid NOT NULL REFERENCES staff (id),
    checked_at timestamptz NOT NULL,
    accepted_by uuid REFERENCES staff (id),
    accepted_at timestamptz,
    CHECK ((accepted_by IS NULL) = (accepted_at IS NULL)),
    CHECK (accepted_at IS NULL OR status IN ('active', 'unavailable'))
);

CREATE INDEX npi_registry_checks_latest ON npi_registry_checks (practice_id, checked_at DESC);

GRANT SELECT, INSERT, UPDATE (accepted_by, accepted_at) ON npi_registry_checks TO app_runtime;
ALTER TABLE npi_registry_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY npi_registry_checks_practice_visibility ON npi_registry_checks
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE npi_registry_checks;
