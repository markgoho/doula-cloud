-- +goose Up
-- #2754: Staff-only Notes on a Client -- dated entries on the person, each
-- with who wrote it, so what a Doula should know about a returning
-- Client's earlier care reaches her (the Care Plan belongs to one piece of
-- care). Never served to the portal: no policy below admits a Client
-- session, and no portal route reads the table.
--
-- The body is a person's sensitive data, so it is sealed the way a Client's
-- activity diff is (ADR-0027, clientkey.Seal): one jsonb envelope per row,
-- under a Client's own key. sealed_under_client_id names whose key, because
-- a merge (ADR-0040) moves a note to the surviving record by changing
-- client_id alone, and the absorbed record's key stays standing. Erasing
-- the Client deletes her notes outright and shreds both keys.
--
-- Reach follows the Client record's own rule (ADR-0017, "edit follows
-- read"): an Owner, an Admin or an employed Doula on every Client, and a
-- contractor holding neither role only on a Client she holds a granted
-- attachment for. client_notes_reach is that rule as one predicate, so
-- the database refuses what the handler refuses.
--
-- A note is written once and corrected by its author only: changed_at is
-- NULL until then. It is removed by its author, an Owner or an Admin.
CREATE TABLE client_notes (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id            uuid NOT NULL REFERENCES practices (id),
    client_id              uuid NOT NULL REFERENCES clients (id),
    sealed_under_client_id uuid NOT NULL REFERENCES clients (id),
    author_staff_id        uuid NOT NULL REFERENCES staff (id),
    body                   jsonb NOT NULL,
    created_at             timestamptz NOT NULL,
    changed_at             timestamptz,
    CONSTRAINT client_notes_changed_after_created CHECK (changed_at IS NULL OR changed_at >= created_at)
);

CREATE INDEX client_notes_client_newest ON client_notes (client_id, created_at DESC, id DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON client_notes TO app_runtime;

-- +goose StatementBegin
CREATE FUNCTION client_notes_reach(p_client uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM practice_memberships pm
        WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
          AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
          AND (pm.employment_type <> 'contractor' OR pm.roles && ARRAY['owner', 'admin']::practice_role[])
    ) OR EXISTS (
        SELECT 1 FROM engagement_attachments ea
        JOIN engagements e ON e.id = ea.engagement_id
        WHERE e.client_id = p_client
          AND ea.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
          AND ea.state = 'granted'
    );
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION client_notes_reach(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION client_notes_reach(uuid) TO app_runtime;

ALTER TABLE client_notes ENABLE ROW LEVEL SECURITY;

-- A tombstone is readable here for one reason: the merge reads its notes to
-- move them. Nothing serves a tombstone's notes to a person.
-- +goose StatementBegin
CREATE POLICY client_notes_select ON client_notes
    FOR SELECT
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND (
            client_notes_reach(client_id)
            OR EXISTS (SELECT 1 FROM clients c WHERE c.id = client_notes.client_id AND c.merged_into IS NOT NULL)
        )
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY client_notes_insert ON client_notes
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND author_staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
        AND client_notes_reach(client_id)
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client_notes.client_id AND c.standing = 'live')
    );
-- +goose StatementEnd

-- An author corrects her own entry, on a record that is still live.
-- +goose StatementBegin
CREATE POLICY client_notes_update_own ON client_notes
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND author_staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
        AND client_notes_reach(client_id)
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client_notes.client_id AND c.standing = 'live')
    )
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND author_staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
    );
-- +goose StatementEnd

-- The merge's move (ADR-0040): a note on a tombstone goes to a live record
-- of the same Practice, and nothing else about it changes who may write it.
-- +goose StatementBegin
CREATE POLICY client_notes_merge_move ON client_notes
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client_notes.client_id AND c.merged_into IS NOT NULL)
    )
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client_notes.client_id AND c.standing = 'live')
    );
-- +goose StatementEnd

-- Removal is the author's, an Owner's or an Admin's -- or the erasure's,
-- which deletes a Client's notes once her record is erased and runs with no
-- Staff member at all when it finishes a Practice's deletion.
-- +goose StatementBegin
CREATE POLICY client_notes_delete ON client_notes
    FOR DELETE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND (
            (
                client_notes_reach(client_id)
                AND (
                    author_staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
                    OR EXISTS (
                        SELECT 1 FROM practice_memberships pm
                        WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
                          AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
                          AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
                    )
                )
            )
            OR EXISTS (
                SELECT 1 FROM clients c
                WHERE c.id = client_notes.client_id AND c.standing IN ('erased', 'merged_then_erased')
            )
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP POLICY client_notes_delete ON client_notes;
DROP POLICY client_notes_merge_move ON client_notes;
DROP POLICY client_notes_update_own ON client_notes;
DROP POLICY client_notes_insert ON client_notes;
DROP POLICY client_notes_select ON client_notes;
REVOKE EXECUTE ON FUNCTION client_notes_reach(uuid) FROM app_runtime;
DROP FUNCTION client_notes_reach(uuid);
DROP TABLE client_notes;
