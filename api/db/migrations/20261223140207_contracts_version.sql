-- +goose Up
-- #4240: a Client's signature names the version of the Contract it was read
-- at. Only a Sent Contract counts, so a signed one keeps the version signed.
ALTER TABLE contracts ADD COLUMN version bigint NOT NULL DEFAULT 1;

-- +goose StatementBegin
CREATE FUNCTION contracts_count_version() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    NEW.version := OLD.version;
    IF OLD.status = 'sent'
       AND (NEW.prose, NEW.merge_field_values, NEW.amount_cents)
           IS DISTINCT FROM (OLD.prose, OLD.merge_field_values, OLD.amount_cents) THEN
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER contracts_count_version
    BEFORE UPDATE ON contracts
    FOR EACH ROW EXECUTE FUNCTION contracts_count_version();

-- +goose Down
DROP TRIGGER contracts_count_version ON contracts;
DROP FUNCTION contracts_count_version();
ALTER TABLE contracts DROP COLUMN version;
