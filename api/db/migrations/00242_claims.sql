-- +goose Up
-- #3473 (spec #3461, #3383): a Claim is its own record on an Engagement, never
-- an Invoice. It has versions: version 1 is the draft a person builds, and the
-- send (#3474) freezes it; a correction (frequency code 7) or a void (8) is a
-- new version, never an edit. Each version carries its own patient control
-- number, at most 17 characters of A-Z and 0-9 (CLM01 in the 837P), which the
-- clearinghouse answers by, so a response matches PCN -> version -> Claim.
--
-- claim_visits is the Claim's hold on each Visit it bills. It mirrors into
-- visit_billing_claims (00241), the table whose unique index keeps a Visit on
-- one Claim or Superbill that is not void. live = false (a void, #3475) frees
-- the Visit.
--
-- A line snapshots what it was checked against (payer, service, region, rate,
-- limits) so a later rate change never rewrites what was billed. The
-- practitioner attestation for a birth line sits on the line with who and
-- when. No member ID or other Client identity lives here: the Payer period
-- holds it.
CREATE TABLE claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    engagement_id uuid NOT NULL REFERENCES engagements (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES staff (id)
);

CREATE INDEX claims_by_engagement ON claims (engagement_id, created_at);

CREATE TABLE claim_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    claim_id uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version >= 1),
    frequency_code text NOT NULL CHECK (frequency_code IN ('1', '7', '8')),
    patient_control_number text NOT NULL UNIQUE
        CONSTRAINT claim_versions_pcn_shape CHECK (patient_control_number ~ '^[A-Z0-9]{1,17}$'),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'frozen')),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES staff (id),
    frozen_at timestamptz,
    frozen_by uuid REFERENCES staff (id),
    UNIQUE (claim_id, version),
    CONSTRAINT claim_versions_frozen_has_who_and_when CHECK ((status = 'frozen') = (frozen_at IS NOT NULL))
);

CREATE TABLE claim_visits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    claim_id uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    visit_id uuid NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    live boolean NOT NULL DEFAULT true,
    UNIQUE (claim_id, visit_id)
);

CREATE TABLE claim_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    version_id uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    position integer NOT NULL,
    visit_id uuid NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    service_date date NOT NULL,
    payer_id text NOT NULL,
    program_id text NOT NULL,
    payer_period_id uuid NOT NULL REFERENCES payer_periods (id),
    service_id text NOT NULL,
    procedure_code text NOT NULL,
    modifiers jsonb NOT NULL DEFAULT '[]',
    units integer NOT NULL CHECK (units >= 0),
    place_of_service text NOT NULL,
    diagnosis_code text NOT NULL,
    rendering_staff_id uuid NOT NULL REFERENCES staff (id),
    rendering_npi text,
    minutes integer,
    region text NOT NULL,
    region_place text,
    rate_cents integer,
    expected_cents integer,
    rate_effective_from date,
    limits jsonb NOT NULL DEFAULT '[]',
    practitioner_attested_by uuid REFERENCES staff (id),
    practitioner_attested_at timestamptz,
    UNIQUE (version_id, visit_id),
    CONSTRAINT claim_lines_attestation_has_who_and_when CHECK ((practitioner_attested_by IS NULL) = (practitioner_attested_at IS NULL))
);

CREATE INDEX claim_lines_by_version ON claim_lines (version_id, position);
CREATE INDEX claim_lines_by_visit ON claim_lines (visit_id);

-- +goose StatementBegin
CREATE FUNCTION claim_visits_mirror() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        DELETE FROM visit_billing_claims WHERE kind = 'claim' AND line_id = OLD.id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.live THEN
        INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id)
        VALUES (NEW.practice_id, NEW.visit_id, 'claim', NEW.claim_id, NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER claim_visits_mirror AFTER INSERT OR UPDATE OR DELETE ON claim_visits
    FOR EACH ROW EXECUTE FUNCTION claim_visits_mirror();

REVOKE EXECUTE ON FUNCTION claim_visits_mirror() FROM PUBLIC;

-- +goose StatementBegin
CREATE FUNCTION claim_lines_frozen() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    version_status text;
BEGIN
    SELECT status INTO version_status FROM claim_versions WHERE id = COALESCE(NEW.version_id, OLD.version_id);
    IF version_status = 'frozen' THEN
        RAISE EXCEPTION 'a frozen Claim version is never edited' USING ERRCODE = 'check_violation';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER claim_lines_frozen BEFORE UPDATE OR DELETE ON claim_lines
    FOR EACH ROW EXECUTE FUNCTION claim_lines_frozen();

-- +goose StatementBegin
CREATE FUNCTION claim_versions_frozen() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'frozen' AND (NEW.status, NEW.frozen_at, NEW.frozen_by, NEW.frequency_code, NEW.patient_control_number, NEW.version, NEW.claim_id)
        IS DISTINCT FROM (OLD.status, OLD.frozen_at, OLD.frozen_by, OLD.frequency_code, OLD.patient_control_number, OLD.version, OLD.claim_id) THEN
        RAISE EXCEPTION 'a frozen Claim version is never edited' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER claim_versions_frozen BEFORE UPDATE ON claim_versions
    FOR EACH ROW EXECUTE FUNCTION claim_versions_frozen();

GRANT SELECT, INSERT, UPDATE, DELETE ON claims, claim_versions, claim_visits, claim_lines TO app_runtime;

ALTER TABLE claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE claim_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY claims_practice_visibility ON claims
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_versions_practice_visibility ON claim_versions
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_visits_practice_visibility ON claim_visits
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY claim_lines_practice_visibility ON claim_lines
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE claim_lines;
DROP TABLE claim_visits;
DROP TABLE claim_versions;
DROP TABLE claims;
DROP FUNCTION claim_lines_frozen();
DROP FUNCTION claim_versions_frozen();
DROP FUNCTION claim_visits_mirror();
