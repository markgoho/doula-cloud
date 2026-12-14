-- +goose Up
-- A Superbill (#3378, #3392) is a Practice's itemized, coded receipt for care a
-- Client has already paid for. One migration creates the whole schema, the
-- draft, issued and voided columns together, so the tickets that issue, void
-- and render it add no columns here.
--
-- A draft reads every frozen column live and leaves it NULL. Issuing (a later
-- ticket) fills the reference, the issue instant and issuer, the Client's
-- details as they were that day, the provider block, the amount paid, and on
-- each line the doula's name, NPI and certification. An issued Superbill is
-- never edited; a voided one keeps its record.
--
-- superbill_lines.live is true while its Superbill is not void. The partial
-- unique index on it is what keeps a Visit on one non-void Superbill: the
-- void ticket flips live to false on that Superbill's lines in the same
-- transaction that voids it.
--
-- The reference is claimed at issue from a per-Practice counter (#3390 adds
-- practices.next_superbill_sequence); until then it is NULL.
CREATE TYPE superbill_status AS ENUM ('draft', 'issued', 'voided');

CREATE TYPE superbill_service_type AS ENUM ('prenatal', 'labor_and_birth', 'postpartum');

CREATE TABLE superbills (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    engagement_id uuid NOT NULL REFERENCES engagements (id),
    status superbill_status NOT NULL DEFAULT 'draft',
    reference text,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES staff (id),
    issued_at timestamptz,
    issued_by uuid REFERENCES staff (id),
    amount_paid_cents bigint,
    client_given_name text,
    client_family_name text,
    client_date_of_birth date,
    client_address_line1 text,
    client_address_line2 text,
    client_address_locality text,
    client_address_region text,
    client_address_postal_code text,
    provider_billing_name text,
    provider_address_line1 text,
    provider_address_line2 text,
    provider_address_locality text,
    provider_address_region text,
    provider_address_postal_code text,
    provider_phone text,
    provider_ein text,
    provider_npi text,
    voided_at timestamptz,
    voided_by uuid REFERENCES staff (id),
    void_reason text,
    CONSTRAINT superbills_reference_per_practice UNIQUE (practice_id, reference)
);

CREATE INDEX superbills_by_engagement ON superbills (engagement_id);

CREATE TABLE superbill_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    superbill_id uuid NOT NULL REFERENCES superbills (id) ON DELETE CASCADE,
    position integer NOT NULL,
    visit_id uuid REFERENCES visits (id),
    live boolean NOT NULL DEFAULT true,
    service_date date NOT NULL,
    service_type superbill_service_type NOT NULL,
    procedure_code text NOT NULL,
    modifier text,
    minutes integer,
    units integer NOT NULL,
    place_of_service text NOT NULL,
    diagnosis_code text NOT NULL,
    charge_cents bigint NOT NULL,
    staff_id uuid REFERENCES staff (id),
    staff_name text,
    staff_npi text,
    staff_certification text
);

CREATE INDEX superbill_lines_by_superbill ON superbill_lines (superbill_id, position);

CREATE UNIQUE INDEX superbill_lines_one_live_per_visit ON superbill_lines (visit_id) WHERE visit_id IS NOT NULL AND live;

GRANT SELECT, INSERT, UPDATE, DELETE ON superbills TO app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON superbill_lines TO app_runtime;

ALTER TABLE superbills ENABLE ROW LEVEL SECURITY;

ALTER TABLE superbill_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY superbills_practice_visibility ON superbills
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

CREATE POLICY superbill_lines_practice_visibility ON superbill_lines
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- A Client reads only an issued Superbill of her own Engagement; a draft and
-- a voided one never reach her.
CREATE POLICY superbills_client_visibility ON superbills FOR SELECT
    USING (
        status = 'issued'
        AND EXISTS (
            SELECT 1 FROM engagements e
            WHERE e.id = superbills.engagement_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY superbill_lines_client_visibility ON superbill_lines FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM superbills s
            JOIN engagements e ON e.id = s.engagement_id
            WHERE s.id = superbill_lines.superbill_id
              AND s.status = 'issued'
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

-- +goose Down
DROP TABLE superbill_lines;

DROP TABLE superbills;

DROP TYPE superbill_service_type;

DROP TYPE superbill_status;
