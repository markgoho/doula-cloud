-- +goose Up
-- #4297: each answer the public NPI registry gave about a person's own NPI when
-- they saved it, and whether they went on where the entry differed. staff_name
-- is their name at that moment. A login deletion takes the number and both
-- names off and keeps the rest (ADR-0033).
CREATE TABLE staff_npi_checks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id uuid NOT NULL REFERENCES staff (id),
    npi text,
    staff_name text,
    status text NOT NULL CHECK (status IN ('active', 'deactivated', 'not_listed', 'unavailable')),
    registry_name text,
    registry_kind text NOT NULL,
    name_differs boolean NOT NULL,
    kind_differs boolean NOT NULL,
    checked_at timestamptz NOT NULL,
    accepted_at timestamptz,
    CHECK (accepted_at IS NULL OR name_differs OR kind_differs)
);

CREATE INDEX staff_npi_checks_latest ON staff_npi_checks (staff_id, checked_at DESC);

GRANT SELECT, INSERT, UPDATE (npi, staff_name, registry_name, accepted_at) ON staff_npi_checks TO app_runtime;
ALTER TABLE staff_npi_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_npi_checks_self ON staff_npi_checks
    USING (
        NULLIF(current_setting('app.current_practice_id', true), '') IS NULL
        AND staff_id = current_staff_id()
    );

-- +goose Down
DROP TABLE staff_npi_checks;
