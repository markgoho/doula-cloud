-- +goose Up
-- #1715: an Add a Client form somebody has not saved yet. It is that Staff
-- member's own at that Practice: nobody else reads it, and it goes when it is
-- saved or discarded, or when the Membership does.
CREATE TABLE client_drafts (
    practice_id uuid NOT NULL,
    staff_id uuid NOT NULL,
    -- Named by the form, so a save sent twice is one draft. In the key with
    -- its writer, so a name somebody else used is still a draft of one's own.
    id uuid NOT NULL,
    given_name text NOT NULL,
    family_name text NOT NULL,
    preferred_name text NOT NULL,
    -- Both blank where the draft is of a Consultation Request, which holds them.
    email text NOT NULL,
    phone text NOT NULL,
    consultation_request_id uuid REFERENCES consultation_requests (id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (practice_id, staff_id, id),
    FOREIGN KEY (practice_id, staff_id) REFERENCES practice_memberships (practice_id, staff_id) ON DELETE CASCADE,
    CHECK (consultation_request_id IS NULL OR (email = '' AND phone = ''))
);
CREATE INDEX client_drafts_consultation_request_id_idx ON client_drafts (consultation_request_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON client_drafts TO app_runtime;
ALTER TABLE client_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY client_drafts_own ON client_drafts
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
       AND staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid);

-- A request that stopped waiting was added, or its details were deleted, so a
-- draft of it goes too, whoever wrote it.
-- +goose StatementBegin
CREATE FUNCTION client_drafts_go_with_their_request() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    DELETE FROM client_drafts WHERE consultation_request_id = NEW.id;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION client_drafts_go_with_their_request() FROM PUBLIC;
CREATE TRIGGER client_drafts_go_with_their_request
    AFTER UPDATE OF state ON consultation_requests
    FOR EACH ROW WHEN (OLD.state = 'waiting' AND NEW.state <> 'waiting')
    EXECUTE FUNCTION client_drafts_go_with_their_request();

-- +goose Down
DROP TRIGGER client_drafts_go_with_their_request ON consultation_requests;
DROP FUNCTION client_drafts_go_with_their_request();
DROP TABLE client_drafts;
