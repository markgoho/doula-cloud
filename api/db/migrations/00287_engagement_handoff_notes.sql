-- +goose Up
CREATE TABLE engagement_handoff_notes (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id     uuid NOT NULL REFERENCES practices (id),
    engagement_id   uuid NOT NULL REFERENCES engagements (id),
    author_staff_id uuid NOT NULL REFERENCES staff (id),
    body            text NOT NULL,
    created_at      timestamptz NOT NULL
);

CREATE INDEX engagement_handoff_notes_newest ON engagement_handoff_notes (engagement_id, created_at DESC, id DESC);

GRANT SELECT, INSERT ON engagement_handoff_notes TO app_runtime;

-- +goose StatementBegin
CREATE FUNCTION engagement_handoff_notes_reach(p_engagement uuid)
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
        WHERE ea.engagement_id = p_engagement
          AND ea.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
          AND ea.state = 'granted'
    );
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION engagement_handoff_notes_reach(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION engagement_handoff_notes_reach(uuid) TO app_runtime;

ALTER TABLE engagement_handoff_notes ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY engagement_handoff_notes_select ON engagement_handoff_notes
    FOR SELECT
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND engagement_handoff_notes_reach(engagement_id)
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY engagement_handoff_notes_insert ON engagement_handoff_notes
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND author_staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
        AND engagement_handoff_notes_reach(engagement_id)
        AND EXISTS (
            SELECT 1 FROM engagements e
            WHERE e.id = engagement_handoff_notes.engagement_id
              AND e.practice_id = engagement_handoff_notes.practice_id
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP TABLE engagement_handoff_notes;
DROP FUNCTION engagement_handoff_notes_reach(uuid);
