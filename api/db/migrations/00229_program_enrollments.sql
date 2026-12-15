-- +goose Up
-- A doula's Program enrollment (#3468, spec #3461): one row per Membership
-- per program or plan, the id of a payer in the rates file. It lives on the
-- Membership, not the staff row: the same person enrolled through two
-- Practices holds two. provider_id is her ID with the program, group_npi the
-- group a New York doula is affiliated with, revalidation_due the date the
-- program says she must revalidate by.
--
-- Ready to bill is derived on read from these rows and never stored.
CREATE TABLE program_enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    membership_id uuid NOT NULL REFERENCES practice_memberships (id) ON DELETE CASCADE,
    payer_id text NOT NULL,
    provider_id text NOT NULL DEFAULT '',
    status text NOT NULL CHECK (status IN ('applied', 'active', 'ended')),
    effective_from date,
    revalidation_due date,
    group_npi text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (membership_id, payer_id)
);

CREATE INDEX program_enrollments_practice_idx ON program_enrollments (practice_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON program_enrollments TO app_runtime;

ALTER TABLE program_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY program_enrollments_practice_visibility ON program_enrollments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE program_enrollments;
