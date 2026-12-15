-- +goose Up
-- #3473 (spec #3461): one Visit, one billing record. A Visit sits on at most
-- one live line across Superbills and Claims. Superbill already holds a Visit
-- to one live Superbill line (00199); a partial unique index cannot span two
-- tables, so each billing line mirrors itself into this one table and the
-- index here is the cross-table rule. superbill_lines keeps it in step by
-- trigger; claim_lines (00242) by trigger. A void sets live = false on its
-- lines, which frees the Visit. The functions are SECURITY DEFINER so a
-- delete outside a Practice session (a cascade) still clears its mirror.
CREATE TABLE visit_billing_claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    visit_id uuid NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('superbill', 'claim')),
    record_id uuid NOT NULL,
    line_id uuid NOT NULL,
    UNIQUE (kind, line_id)
);

CREATE UNIQUE INDEX visit_billing_claims_one_per_visit ON visit_billing_claims (visit_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON visit_billing_claims TO app_runtime;

ALTER TABLE visit_billing_claims ENABLE ROW LEVEL SECURITY;

CREATE POLICY visit_billing_claims_practice_visibility ON visit_billing_claims
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE FUNCTION superbill_lines_mirror() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        DELETE FROM visit_billing_claims WHERE kind = 'superbill' AND line_id = OLD.id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.visit_id IS NOT NULL AND NEW.live THEN
        INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id)
        VALUES (NEW.practice_id, NEW.visit_id, 'superbill', NEW.superbill_id, NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER superbill_lines_mirror AFTER INSERT OR UPDATE OR DELETE ON superbill_lines
    FOR EACH ROW EXECUTE FUNCTION superbill_lines_mirror();

REVOKE EXECUTE ON FUNCTION superbill_lines_mirror() FROM PUBLIC;

INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id)
SELECT practice_id, visit_id, 'superbill', superbill_id, id FROM superbill_lines WHERE visit_id IS NOT NULL AND live;

-- +goose Down
DROP TRIGGER superbill_lines_mirror ON superbill_lines;
DROP FUNCTION superbill_lines_mirror();
DROP TABLE visit_billing_claims;
