-- +goose Up
-- #3476 (spec #3461, #3383): a correction (frequency code 7) and a void (8) are
-- new versions of a Claim, never edits. Each names the sent version it
-- replaces or withdraws, and carries the payer's own claim control number for
-- it, which the 837P needs in REF*F8 (Stedi's originalReferenceNumber). The
-- number is copied onto the version when the person opens the correction, so
-- the send reads one place and a later file from the payer changes nothing
-- already filed. A version filed again before any payer adjudicated it keeps
-- both, with its patient control number.
ALTER TABLE claim_versions
    ADD COLUMN corrects_version_id uuid REFERENCES claim_versions (id),
    ADD COLUMN payer_claim_number text;

ALTER TABLE claim_versions
    ADD CONSTRAINT claim_versions_resubmission_names_original CHECK (
        (frequency_code = '1') = (corrects_version_id IS NULL AND payer_claim_number IS NULL)
        AND (frequency_code = '1' OR (corrects_version_id IS NOT NULL AND payer_claim_number IS NOT NULL)));

-- +goose StatementBegin
CREATE FUNCTION claim_versions_resubmission_frozen() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'frozen' AND (NEW.corrects_version_id, NEW.payer_claim_number)
        IS DISTINCT FROM (OLD.corrects_version_id, OLD.payer_claim_number) THEN
        RAISE EXCEPTION 'a frozen Claim version is never edited' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER claim_versions_resubmission_frozen BEFORE UPDATE ON claim_versions
    FOR EACH ROW EXECUTE FUNCTION claim_versions_resubmission_frozen();

-- +goose Down
DROP TRIGGER claim_versions_resubmission_frozen ON claim_versions;
DROP FUNCTION claim_versions_resubmission_frozen();
ALTER TABLE claim_versions
    DROP CONSTRAINT claim_versions_resubmission_names_original,
    DROP COLUMN payer_claim_number,
    DROP COLUMN corrects_version_id;
