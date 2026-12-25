-- +goose Up
-- #4718: a sent Contract can go back to a Draft, be changed and be sent
-- again. A Draft's changes don't move the version, so taking it back does:
-- a signature on the copy that was taken back is then refused.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contracts_count_version() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    NEW.version := OLD.version;
    IF OLD.status = 'sent'
       AND (NEW.status = 'draft'
            OR (NEW.prose, NEW.merge_field_values, NEW.amount_cents,
                NEW.postpartum_minutes, NEW.overnight_minutes, NEW.hourly_cents, NEW.overnight_hourly_cents)
               IS DISTINCT FROM
               (OLD.prose, OLD.merge_field_values, OLD.amount_cents,
                OLD.postpartum_minutes, OLD.overnight_minutes, OLD.hourly_cents, OLD.overnight_hourly_cents)) THEN
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contracts_count_version() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    NEW.version := OLD.version;
    IF OLD.status = 'sent'
       AND (NEW.prose, NEW.merge_field_values, NEW.amount_cents,
            NEW.postpartum_minutes, NEW.overnight_minutes, NEW.hourly_cents, NEW.overnight_hourly_cents)
           IS DISTINCT FROM
           (OLD.prose, OLD.merge_field_values, OLD.amount_cents,
            OLD.postpartum_minutes, OLD.overnight_minutes, OLD.hourly_cents, OLD.overnight_hourly_cents) THEN
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd
