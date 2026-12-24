-- +goose Up
-- No previous revision breaks on this: the running one lets only an Owner
-- make these writes, and every rule here still admits an Owner (#4435).
DROP POLICY practice_websites_practice_visibility ON practice_websites;
DROP POLICY practice_website_events_practice_visibility ON practice_website_events;
DROP POLICY practice_request_links_practice_visibility ON practice_request_links;

CREATE POLICY practice_websites_select ON practice_websites
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY practice_websites_insert ON practice_websites
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY practice_websites_update ON practice_websites
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

CREATE POLICY practice_website_events_select ON practice_website_events
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY practice_website_events_insert ON practice_website_events
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

CREATE POLICY practice_request_links_select ON practice_request_links
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY practice_request_links_insert ON practice_request_links
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY practice_request_links_update ON practice_request_links
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

-- practices has no row-level security, so a trigger holds the same rule for
-- the name. row_security_active leaves out the roles that no row policy binds
-- either: the table owner and a superuser.
-- +goose StatementBegin
CREATE FUNCTION practices_name_owner_or_admin() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF row_security_active('practice_memberships') AND NOT EXISTS (
        SELECT 1 FROM practice_memberships pm
        WHERE pm.practice_id = NEW.id
          AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
          AND pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
          AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
    ) THEN
        RAISE EXCEPTION 'only an Owner or an Admin of a Practice changes its name'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER practices_name_owner_or_admin
    BEFORE UPDATE OF name ON practices
    FOR EACH ROW
    WHEN (NEW.name IS DISTINCT FROM OLD.name)
    EXECUTE FUNCTION practices_name_owner_or_admin();

-- +goose Down
DROP TRIGGER practices_name_owner_or_admin ON practices;
DROP FUNCTION practices_name_owner_or_admin();

DROP POLICY practice_request_links_update ON practice_request_links;
DROP POLICY practice_request_links_insert ON practice_request_links;
DROP POLICY practice_request_links_select ON practice_request_links;
DROP POLICY practice_website_events_insert ON practice_website_events;
DROP POLICY practice_website_events_select ON practice_website_events;
DROP POLICY practice_websites_update ON practice_websites;
DROP POLICY practice_websites_insert ON practice_websites;
DROP POLICY practice_websites_select ON practice_websites;

CREATE POLICY practice_websites_practice_visibility ON practice_websites
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY practice_website_events_practice_visibility ON practice_website_events
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY practice_request_links_practice_visibility ON practice_request_links
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
