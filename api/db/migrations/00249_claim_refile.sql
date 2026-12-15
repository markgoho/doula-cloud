-- +goose Up
-- #3475 (spec #3461, #3383): a webhook has no session, so matching a response
-- by patient control number opens the clearinghouse_webhook_trusted door
-- (00232) to read the one version row that number names, and nothing else.
--
-- A Claim a payer never adjudicated (the clearinghouse's edits refused it, or
-- the payer's 277CA rejected it) is filed again after a fix with the same
-- patient control number and a new Idempotency-Key, as a new version. So the
-- number is no longer unique on its own: it stays unique to one Claim, which a
-- trigger holds, and a response matches the newest version that carries it.
ALTER TABLE claim_versions DROP CONSTRAINT claim_versions_patient_control_number_key;

CREATE INDEX claim_versions_by_pcn ON claim_versions (patient_control_number, version DESC);

-- +goose StatementBegin
CREATE FUNCTION claim_versions_pcn_one_claim() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM claim_versions WHERE patient_control_number = NEW.patient_control_number AND claim_id <> NEW.claim_id) THEN
        RAISE EXCEPTION 'a patient control number belongs to one Claim' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER claim_versions_pcn_one_claim BEFORE INSERT ON claim_versions
    FOR EACH ROW EXECUTE FUNCTION claim_versions_pcn_one_claim();

REVOKE EXECUTE ON FUNCTION claim_versions_pcn_one_claim() FROM PUBLIC;

CREATE POLICY claim_versions_webhook_door ON claim_versions FOR SELECT
    USING (current_setting('app.clearinghouse_webhook_trusted', true) = 'true');

-- +goose Down
DROP POLICY claim_versions_webhook_door ON claim_versions;
DROP TRIGGER claim_versions_pcn_one_claim ON claim_versions;
DROP FUNCTION claim_versions_pcn_one_claim();
DROP INDEX claim_versions_by_pcn;
ALTER TABLE claim_versions ADD CONSTRAINT claim_versions_patient_control_number_key UNIQUE (patient_control_number);
