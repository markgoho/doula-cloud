-- +goose Up
-- #4194: a clearinghouse sends an acknowledgment of its own before the payer
-- does. Its acceptance says the file was passed on, not that the payer took it.
ALTER TABLE claim_acknowledgments ADD COLUMN from_clearinghouse boolean NOT NULL DEFAULT false;

-- What the payer's answer to a withdrawal did to the Claim's hold on a Visit:
-- 'accepted' freed it, 'refused' took that back while another record has the
-- Visit, so this Claim gets it when that record lets go. NULL otherwise.
ALTER TABLE claim_visits ADD COLUMN withdrawal text
    CHECK (withdrawal IS NULL OR (withdrawal IN ('accepted', 'refused') AND NOT live));

CREATE INDEX claim_visits_withdrawal_refused ON claim_visits (visit_id) WHERE withdrawal = 'refused';

-- +goose StatementBegin
CREATE FUNCTION claim_visits_take_back() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE claim_visits SET live = true, withdrawal = NULL
     WHERE id = (SELECT id FROM claim_visits WHERE visit_id = OLD.visit_id AND withdrawal = 'refused' ORDER BY id LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM visit_billing_claims WHERE visit_id = OLD.visit_id);
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- Deferred, because a record that moves or replaces its lines lets go of a
-- Visit and takes it again in one transaction.
CREATE CONSTRAINT TRIGGER claim_visits_take_back AFTER DELETE ON visit_billing_claims
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION claim_visits_take_back();

REVOKE EXECUTE ON FUNCTION claim_visits_take_back() FROM PUBLIC;

-- +goose Down
DROP TRIGGER claim_visits_take_back ON visit_billing_claims;
DROP FUNCTION claim_visits_take_back();
DROP INDEX claim_visits_withdrawal_refused;
ALTER TABLE claim_visits DROP COLUMN withdrawal;
ALTER TABLE claim_acknowledgments DROP COLUMN from_clearinghouse;
