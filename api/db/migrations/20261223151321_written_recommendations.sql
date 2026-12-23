-- +goose Up
-- #4201: a licensed practitioner's written recommendation for doula care, as a
-- Staff member noted it from the signed paper. A row is never changed. The
-- newest one of a pregnancy stands, and Erasure keeps every one with the
-- record of care: it names the practitioner and nothing about the Client.
CREATE TABLE written_recommendations (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id       uuid NOT NULL REFERENCES practices (id),
    client_id         uuid NOT NULL REFERENCES clients (id),
    practitioner_name text NOT NULL,
    license_number    text NOT NULL,
    signed_on         date NOT NULL,
    recorded_by       uuid NOT NULL REFERENCES staff (id),
    recorded_at       timestamptz NOT NULL
);

CREATE INDEX written_recommendations_newest ON written_recommendations (client_id, recorded_at DESC, id DESC);

GRANT SELECT, INSERT, UPDATE (client_id) ON written_recommendations TO app_runtime;

ALTER TABLE written_recommendations ENABLE ROW LEVEL SECURITY;

CREATE POLICY written_recommendations_select ON written_recommendations
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

CREATE POLICY written_recommendations_insert ON written_recommendations
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND recorded_by = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
        AND client_notes_reach(client_id)
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = written_recommendations.client_id AND c.standing = 'live')
    );

-- The merge's move (ADR-0040), as telehealth_consents_merge_move.
CREATE POLICY written_recommendations_merge_move ON written_recommendations
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = written_recommendations.client_id AND c.merged_into IS NOT NULL)
    )
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = written_recommendations.client_id AND c.standing = 'live')
    );

-- A sent Claim rests on a standing order, a written recommendation, or one for
-- some of its dates and the other for the rest.
ALTER TABLE claim_versions
    ADD COLUMN written_recommendation_id uuid REFERENCES written_recommendations (id),
    DROP CONSTRAINT claim_versions_recommendation_basis_check;

ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_recommendation_basis_check
        CHECK (recommendation_basis IN ('standing_order', 'written_recommendation', 'order_and_written'));

ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_names_its_written_recommendation
        CHECK ((written_recommendation_id IS NOT NULL) = (recommendation_basis IS NOT NULL AND recommendation_basis <> 'standing_order'));

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION claim_versions_frozen() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'frozen' AND (NEW.status, NEW.frozen_at, NEW.frozen_by, NEW.frequency_code, NEW.patient_control_number, NEW.version, NEW.claim_id, NEW.recommendation_basis, NEW.recommendation_source, NEW.written_recommendation_id)
        IS DISTINCT FROM (OLD.status, OLD.frozen_at, OLD.frozen_by, OLD.frequency_code, OLD.patient_control_number, OLD.version, OLD.claim_id, OLD.recommendation_basis, OLD.recommendation_source, OLD.written_recommendation_id) THEN
        RAISE EXCEPTION 'a frozen Claim version is never edited' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION claim_versions_frozen() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'frozen' AND (NEW.status, NEW.frozen_at, NEW.frozen_by, NEW.frequency_code, NEW.patient_control_number, NEW.version, NEW.claim_id, NEW.recommendation_basis, NEW.recommendation_source)
        IS DISTINCT FROM (OLD.status, OLD.frozen_at, OLD.frozen_by, OLD.frequency_code, OLD.patient_control_number, OLD.version, OLD.claim_id, OLD.recommendation_basis, OLD.recommendation_source) THEN
        RAISE EXCEPTION 'a frozen Claim version is never edited' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
ALTER TABLE claim_versions
    DROP CONSTRAINT claim_versions_names_its_written_recommendation,
    DROP CONSTRAINT claim_versions_recommendation_basis_check,
    DROP COLUMN written_recommendation_id;
ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_recommendation_basis_check CHECK (recommendation_basis IN ('standing_order'));
DROP TABLE written_recommendations;
