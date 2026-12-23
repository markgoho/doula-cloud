-- +goose Up
-- #4066: what a Doula's Program enrollments said on the day the Membership
-- ended. Ending a Membership deletes program_enrollments with it, and a Claim
-- for care given before that day is still checked against the enrollment of the
-- date of service. No provider_id: no Claim carries it, and it identifies the
-- person (ADR-0033). The trigger covers every way a Membership ends.
CREATE TABLE departed_program_enrollments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    staff_id uuid NOT NULL REFERENCES staff (id),
    payer_id text NOT NULL,
    status text NOT NULL CHECK (status IN ('applied', 'active', 'ended')),
    effective_from date,
    revalidation_due date,
    group_npi text NOT NULL,
    membership_ended_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX departed_program_enrollments_by_staff ON departed_program_enrollments (practice_id, staff_id, payer_id);

GRANT SELECT, INSERT ON departed_program_enrollments TO app_runtime;

ALTER TABLE departed_program_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY departed_program_enrollments_practice_visibility ON departed_program_enrollments
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE FUNCTION keep_departed_program_enrollments() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO departed_program_enrollments (practice_id, staff_id, payer_id, status, effective_from, revalidation_due, group_npi)
    SELECT OLD.practice_id, OLD.staff_id, payer_id, status, effective_from, revalidation_due, group_npi
      FROM program_enrollments WHERE membership_id = OLD.id;
    RETURN OLD;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER practice_memberships_keep_enrollments
    BEFORE DELETE ON practice_memberships
    FOR EACH ROW EXECUTE FUNCTION keep_departed_program_enrollments();

-- +goose Down
DROP TRIGGER practice_memberships_keep_enrollments ON practice_memberships;
DROP FUNCTION keep_departed_program_enrollments();
DROP TABLE departed_program_enrollments;
