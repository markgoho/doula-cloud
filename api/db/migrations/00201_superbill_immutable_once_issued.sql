-- +goose Up
-- An issued Superbill (#3378, #3393) is the document a Client sent to her
-- insurer, so the copy Staff see must stay the copy she sent. The handlers
-- refuse an edit with a 409; this makes the database refuse it too, for a
-- path that does not go through them.
--
-- What an issued or voided Superbill may still change, and nothing else:
--   - an issued one becomes voided, filling voided_at, voided_by and
--     void_reason (#3397);
--   - the Client's frozen name, date of birth and address, and the void
--     reason, may be set to NULL, which is Erasure's redaction (#3398,
--     ADR-0027).
-- A line of a Superbill that is not a draft may change only `live`, to false,
-- which is what a void does so the Visit is free again. A line is never
-- added to or removed from one.
-- +goose StatementBegin
CREATE FUNCTION superbills_immutable_once_issued() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    erasable text[] := ARRAY[
        'client_given_name', 'client_family_name', 'client_date_of_birth',
        'client_address_line1', 'client_address_line2', 'client_address_locality',
        'client_address_region', 'client_address_postal_code', 'void_reason'];
    voiding boolean := OLD.status = 'issued' AND NEW.status = 'voided';
    old_row jsonb := to_jsonb(OLD);
    new_row jsonb := to_jsonb(NEW);
    col text;
BEGIN
    IF OLD.status = 'draft' THEN
        RETURN NEW;
    END IF;
    IF NEW.status <> OLD.status AND NOT voiding THEN
        RAISE EXCEPTION 'a % Superbill cannot become %', OLD.status, NEW.status;
    END IF;
    FOREACH col IN ARRAY erasable LOOP
        IF new_row -> col <> 'null'::jsonb AND new_row -> col <> old_row -> col
           AND NOT (voiding AND col = 'void_reason') THEN
            RAISE EXCEPTION 'an issued Superbill is immutable: % cannot change', col;
        END IF;
    END LOOP;
    IF voiding THEN
        old_row := old_row - 'status' - 'voided_at' - 'voided_by' - 'void_reason';
        new_row := new_row - 'status' - 'voided_at' - 'voided_by' - 'void_reason';
    END IF;
    old_row := old_row - erasable;
    new_row := new_row - erasable;
    IF old_row <> new_row THEN
        RAISE EXCEPTION 'an issued Superbill is immutable';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER superbills_immutable_once_issued
    BEFORE UPDATE ON superbills
    FOR EACH ROW EXECUTE FUNCTION superbills_immutable_once_issued();

-- +goose StatementBegin
CREATE FUNCTION superbill_lines_frozen_once_issued() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    parent superbill_status;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT status INTO parent FROM superbills WHERE id = NEW.superbill_id;
        IF parent <> 'draft' THEN
            RAISE EXCEPTION 'a line cannot be added to a Superbill that is not a draft';
        END IF;
        RETURN NEW;
    END IF;
    SELECT status INTO parent FROM superbills WHERE id = OLD.superbill_id;
    IF parent IS NULL OR parent = 'draft' THEN
        RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'a line cannot be removed from a Superbill that is not a draft';
    END IF;
    IF (to_jsonb(OLD) - 'live') <> (to_jsonb(NEW) - 'live') OR (NEW.live AND NOT OLD.live) THEN
        RAISE EXCEPTION 'a line of an issued Superbill is immutable';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER superbill_lines_frozen_once_issued
    BEFORE INSERT OR UPDATE OR DELETE ON superbill_lines
    FOR EACH ROW EXECUTE FUNCTION superbill_lines_frozen_once_issued();

-- +goose Down
DROP TRIGGER superbill_lines_frozen_once_issued ON superbill_lines;

DROP FUNCTION superbill_lines_frozen_once_issued();

DROP TRIGGER superbills_immutable_once_issued ON superbills;

DROP FUNCTION superbills_immutable_once_issued();
