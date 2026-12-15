-- +goose Up
-- #3466 (spec #3461, #3381): who pays for an Engagement's care over a
-- stretch of dates. No row means private pay. effective_to is the last day
-- the Payer covers, NULL while it has no end.
--
-- Two periods on one Engagement never overlap, and the database refuses it,
-- not only the handler: the EXCLUDE constraint compares closed date ranges,
-- which needs btree_gist for the uuid equality half. The first constraint of
-- this kind in the repo.
--
-- member_id and sex are PHI and live on the row, never in a plaintext
-- Activity diff. Erasure (ADR-0031) empties both, so the row keeps its dates
-- and plan. confirmed_by_check_id is the Eligibility check that last
-- confirmed the Payer; the table it names arrives with #3467, which adds the
-- foreign key. The portal line "Paid by {payer}" reads it as "confirmed".
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE payer_periods (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    engagement_id uuid NOT NULL REFERENCES engagements (id),
    kind text NOT NULL CHECK (kind IN ('private_pay', 'medicaid_ffs', 'medicaid_managed_care', 'tricare', 'commercial')),
    jurisdiction text,
    plan text,
    member_id text,
    sex text CHECK (sex IN ('F', 'M', 'U')),
    effective_from date NOT NULL,
    effective_to date,
    confirmed_by_check_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES staff (id),
    CONSTRAINT payer_periods_ends_after_it_starts CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT payer_periods_private_pay_holds_nothing CHECK (kind <> 'private_pay' OR (plan IS NULL AND member_id IS NULL AND sex IS NULL)),
    CONSTRAINT payer_periods_never_overlap EXCLUDE USING gist (
        engagement_id WITH =,
        daterange(effective_from, effective_to, '[]') WITH &&
    )
);

CREATE INDEX payer_periods_by_engagement ON payer_periods (engagement_id, effective_from);

GRANT SELECT, INSERT, UPDATE, DELETE ON payer_periods TO app_runtime;

ALTER TABLE payer_periods ENABLE ROW LEVEL SECURITY;

CREATE POLICY payer_periods_practice_visibility ON payer_periods
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The portal reads the plan's name on a confirmed Payer of her own
-- Engagement; the handler selects nothing else.
CREATE POLICY payer_periods_client_visibility ON payer_periods FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM engagements e
            WHERE e.id = payer_periods.engagement_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

-- +goose Down
DROP TABLE payer_periods;
