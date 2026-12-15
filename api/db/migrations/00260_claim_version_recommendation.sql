-- +goose Up
-- #3479 (spec #3461, #1094): the recommendation a Claim relied on is recorded
-- on the version when it is frozen. In New York that is the statewide standing
-- order, so the basis names it and the source is the page of the payer's own
-- guidance the rates file cites. A frozen version never changes, and the
-- recommendation is kept with it for as long as the Claim's records are held.
ALTER TABLE claim_versions
    ADD COLUMN recommendation_basis text CHECK (recommendation_basis IN ('standing_order')),
    ADD COLUMN recommendation_source text;

ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_recommendation_has_source CHECK ((recommendation_basis IS NULL) = (recommendation_source IS NULL));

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

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION claim_versions_frozen() RETURNS trigger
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
ALTER TABLE claim_versions
    DROP CONSTRAINT claim_versions_recommendation_has_source,
    DROP COLUMN recommendation_source,
    DROP COLUMN recommendation_basis;
