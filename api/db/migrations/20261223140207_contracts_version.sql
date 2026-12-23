-- +goose Up
-- #4240: which version of a Contract a Client read, and which one was signed.
-- A Contract is sent at version 1, and each later change to what the Client
-- reads (the text, a merge value, the amount) adds one. A Draft never moves
-- it: no Client reads a Draft. Nothing moves it once the Contract leaves
-- Sent, so a signed Contract keeps the version that was signed, through a
-- void and an Erasure.
ALTER TABLE contracts ADD COLUMN version bigint NOT NULL DEFAULT 1;

-- A trigger, so that a write added later cannot forget to count, and no write
-- can set the number itself.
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
