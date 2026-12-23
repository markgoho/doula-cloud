-- +goose Up
-- #4318: one spent Credit cannot be reused for a second person or a later
-- birth (ADR-0015's freeze rule, amended 2026-12-23).

ALTER TYPE support_person_removed_by ADD VALUE 'substitution';

-- Both facts outlive the columns they are read from: a reopen puts status
-- back, and a due date moves. The trigger below is their one writer.
ALTER TABLE engagements ADD COLUMN ever_completed boolean NOT NULL DEFAULT false;
ALTER TABLE engagements ADD COLUMN first_due_date date;

UPDATE engagements SET ever_completed = (status = 'completed'), first_due_date = due_date;

-- +goose StatementBegin
CREATE FUNCTION engagements_keep_history() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.ever_completed := NEW.status = 'completed';
        NEW.first_due_date := NEW.due_date;
        RETURN NEW;
    END IF;
    NEW.ever_completed := OLD.ever_completed OR NEW.status = 'completed';
    NEW.first_due_date := COALESCE(OLD.first_due_date, NEW.due_date);
    IF NEW.due_date IS DISTINCT FROM OLD.due_date
       AND abs(NEW.due_date - NEW.first_due_date) > 56
       AND coalesce(current_setting('app.allow_due_date_override', true), '') <> 'on' THEN
        RAISE EXCEPTION 'a due date stays within 56 days of the first one; only an Owner or Admin may override it';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER engagements_keep_history
    BEFORE INSERT OR UPDATE ON engagements
    FOR EACH ROW EXECUTE FUNCTION engagements_keep_history();

ALTER TABLE engagements ADD CONSTRAINT engagements_ever_completed_keeps_outcome
    CHECK (NOT ever_completed OR birth_outcome IS NOT NULL);

-- Who accepted portal access, as digests of the name and email the record
-- held then. They exist only while the row is 'accepted', so an Erasure,
-- which unlinks the row, leaves none behind.
ALTER TABLE client_portal_users ADD COLUMN accepted_given_name_digest bytea;
ALTER TABLE client_portal_users ADD COLUMN accepted_family_name_digest bytea;
ALTER TABLE client_portal_users ADD COLUMN accepted_email_digest bytea;

-- +goose StatementBegin
CREATE FUNCTION portal_identity_digest(p_value text) RETURNS bytea
    LANGUAGE sql IMMUTABLE AS $$
    SELECT sha256(convert_to(lower(btrim(coalesce(p_value, ''))), 'UTF8'))
$$;
-- +goose StatementEnd

-- A different person: the given or family name changed AND the email did.
-- +goose StatementBegin
CREATE FUNCTION portal_identity_substituted(pu client_portal_users, p_given text, p_family text, p_email text)
RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$
    SELECT (portal_identity_digest(p_given) <> pu.accepted_given_name_digest
            OR portal_identity_digest(p_family) <> pu.accepted_family_name_digest)
       AND portal_identity_digest(p_email) <> pu.accepted_email_digest
$$;
-- +goose StatementEnd

UPDATE client_portal_users pu
   SET accepted_given_name_digest = portal_identity_digest(c.given_name),
       accepted_family_name_digest = portal_identity_digest(c.family_name),
       accepted_email_digest = portal_identity_digest(c.email)
  FROM clients c
 WHERE c.id = pu.client_id AND pu.state = 'accepted';

-- Taken once, when the row enters 'accepted'. A merge that re-points
-- client_id keeps the values, which is how it is caught.
-- +goose StatementBegin
CREATE FUNCTION client_portal_users_accepted_identity() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.state <> 'accepted' THEN
        NEW.accepted_given_name_digest := NULL;
        NEW.accepted_family_name_digest := NULL;
        NEW.accepted_email_digest := NULL;
    ELSIF TG_OP = 'UPDATE' AND OLD.state = 'accepted' THEN
        NEW.accepted_given_name_digest := OLD.accepted_given_name_digest;
        NEW.accepted_family_name_digest := OLD.accepted_family_name_digest;
        NEW.accepted_email_digest := OLD.accepted_email_digest;
    ELSE
        SELECT portal_identity_digest(c.given_name), portal_identity_digest(c.family_name), portal_identity_digest(c.email)
          INTO NEW.accepted_given_name_digest, NEW.accepted_family_name_digest, NEW.accepted_email_digest
          FROM clients c WHERE c.id = NEW.client_id;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION client_portal_users_accepted_identity() FROM PUBLIC;

-- Named to run after client_portal_users_unlink, which changes the state.
CREATE TRIGGER client_portal_users_zz_accepted_identity
    BEFORE INSERT OR UPDATE ON client_portal_users
    FOR EACH ROW EXECUTE FUNCTION client_portal_users_accepted_identity();

ALTER TABLE client_portal_users ADD CONSTRAINT client_portal_users_accepted_has_digests
    CHECK (
        (state = 'accepted') = (accepted_given_name_digest IS NOT NULL)
        AND (state = 'accepted') = (accepted_family_name_digest IS NOT NULL)
        AND (state = 'accepted') = (accepted_email_digest IS NOT NULL)
    );

-- The database ends the access itself, so no writer of a Client's name or
-- email can leave a login on a record that is now somebody else's. An
-- Erasure is left to its own path, which reads the login before unlinking.
-- +goose StatementBegin
CREATE FUNCTION clients_end_substituted_portal_access() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE client_portal_users pu
       SET identity_uid = NULL
     WHERE pu.client_id = NEW.id
       AND pu.state = 'accepted'
       AND portal_identity_substituted(pu, NEW.given_name, NEW.family_name, NEW.email);
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION clients_end_substituted_portal_access() FROM PUBLIC;

CREATE TRIGGER clients_end_substituted_portal_access
    AFTER UPDATE OF given_name, family_name, email ON clients
    FOR EACH ROW WHEN (NEW.erased_at IS NULL)
    EXECUTE FUNCTION clients_end_substituted_portal_access();

-- +goose Down
DROP TRIGGER clients_end_substituted_portal_access ON clients;
DROP FUNCTION clients_end_substituted_portal_access();
ALTER TABLE client_portal_users DROP CONSTRAINT client_portal_users_accepted_has_digests;
DROP TRIGGER client_portal_users_zz_accepted_identity ON client_portal_users;
DROP FUNCTION client_portal_users_accepted_identity();
DROP FUNCTION portal_identity_substituted(client_portal_users, text, text, text);
DROP FUNCTION portal_identity_digest(text);
ALTER TABLE client_portal_users DROP COLUMN accepted_email_digest;
ALTER TABLE client_portal_users DROP COLUMN accepted_family_name_digest;
ALTER TABLE client_portal_users DROP COLUMN accepted_given_name_digest;
ALTER TABLE engagements DROP CONSTRAINT engagements_ever_completed_keeps_outcome;
DROP TRIGGER engagements_keep_history ON engagements;
DROP FUNCTION engagements_keep_history();
ALTER TABLE engagements DROP COLUMN first_due_date;
ALTER TABLE engagements DROP COLUMN ever_completed;
-- The enum value stays: Postgres cannot drop one.
