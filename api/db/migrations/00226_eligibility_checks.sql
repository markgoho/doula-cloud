-- +goose Up
-- #3467 (spec #3461, #3381): one row per Eligibility check made, asked by a
-- Staff member for a Payer period on a date of service. The check never runs
-- on a schedule, so every row has a person behind it.
--
-- reported_first_name, reported_last_name and reported_date_of_birth are the
-- payer's own spelling, kept for the claim (#3474) to use. raw is the
-- response as received: kept for the record, never shown. All four hold PHI
-- and Erasure (ADR-0031) empties them; the row keeps its outcome and dates.
--
-- payer_periods.confirmed_by_check_id, left without a foreign key by #3466,
-- now names a row here.
CREATE TABLE eligibility_checks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    engagement_id uuid NOT NULL REFERENCES engagements (id),
    payer_period_id uuid NOT NULL REFERENCES payer_periods (id),
    requested_by uuid REFERENCES staff (id),
    checked_at timestamptz NOT NULL,
    date_of_service date NOT NULL,
    clearinghouse_payer_id text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('covered', 'not_covered', 'plan_not_enrolled', 'failed')),
    reason text,
    plan_name text,
    plan text,
    coverage_from date,
    coverage_through date,
    reported_first_name text,
    reported_last_name text,
    reported_date_of_birth date,
    raw bytea
);

CREATE INDEX eligibility_checks_by_period ON eligibility_checks (payer_period_id, checked_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON eligibility_checks TO app_runtime;

ALTER TABLE eligibility_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY eligibility_checks_practice_visibility ON eligibility_checks
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

ALTER TABLE payer_periods
    ADD CONSTRAINT payer_periods_confirmed_by_check_fk
    FOREIGN KEY (confirmed_by_check_id) REFERENCES eligibility_checks (id);

-- +goose Down
ALTER TABLE payer_periods DROP CONSTRAINT payer_periods_confirmed_by_check_fk;
DROP TABLE eligibility_checks;
