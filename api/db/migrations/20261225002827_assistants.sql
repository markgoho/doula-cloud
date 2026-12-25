-- +goose Up
-- #4636: an AI assistant an Owner or an Admin connects to one Practice
-- (ADR-0086). A connection is held by the Membership that made it, so it goes
-- when the Membership goes. It is deleted when it ends: Activity keeps who
-- connected it, who ended it and when.
CREATE TABLE assistant_connections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL,
    staff_id uuid NOT NULL,
    assistant text NOT NULL,
    -- Whether the session that approved it carried a second factor, which is
    -- what a Practice that requires one asks of every request.
    second_factor boolean NOT NULL,
    connected_at timestamptz NOT NULL,
    last_used_at timestamptz,
    FOREIGN KEY (practice_id, staff_id) REFERENCES practice_memberships (practice_id, staff_id) ON DELETE CASCADE,
    UNIQUE (practice_id, staff_id, assistant)
);
CREATE INDEX assistant_connections_staff_id_idx ON assistant_connections (staff_id);

GRANT SELECT, INSERT, DELETE ON assistant_connections TO app_runtime;
GRANT UPDATE (last_used_at) ON assistant_connections TO app_runtime;
ALTER TABLE assistant_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistant_connections_practice_visibility ON assistant_connections
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The codes and tokens of a connection, by their hashes.
CREATE TABLE assistant_tokens (
    token_hash text PRIMARY KEY,
    connection_id uuid NOT NULL REFERENCES assistant_connections (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('code', 'access', 'refresh')),
    code_challenge text,
    expires_at timestamptz NOT NULL,
    spent_at timestamptz,
    CHECK ((kind = 'code') = (code_challenge IS NOT NULL))
);
CREATE INDEX assistant_tokens_connection_id_idx ON assistant_tokens (connection_id);

GRANT SELECT, INSERT, DELETE ON assistant_tokens TO app_runtime;
GRANT UPDATE (spent_at) ON assistant_tokens TO app_runtime;
ALTER TABLE assistant_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistant_tokens_practice_visibility ON assistant_tokens
    USING (EXISTS (SELECT 1 FROM assistant_connections c WHERE c.id = connection_id));

-- Wording an assistant proposed. It changes nothing until a person saves it,
-- and at most one waits for each thing it would change.
CREATE TABLE assistant_suggestions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    staff_id uuid NOT NULL REFERENCES staff (id),
    assistant text NOT NULL,
    target text NOT NULL CHECK (target IN ('contract_terms', 'care_plan', 'birth_plan')),
    wording jsonb NOT NULL,
    suggested_at timestamptz NOT NULL,
    UNIQUE (practice_id, target)
);
CREATE INDEX assistant_suggestions_staff_id_idx ON assistant_suggestions (staff_id);

GRANT SELECT, INSERT, DELETE ON assistant_suggestions TO app_runtime;
ALTER TABLE assistant_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY assistant_suggestions_practice_visibility ON assistant_suggestions
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

ALTER TABLE practices ADD COLUMN assistants_off boolean NOT NULL DEFAULT false;

-- Which connection a token is for, asked before any Practice is known.
-- +goose StatementBegin
CREATE FUNCTION assistant_connection_for_token(p_token_hash text)
RETURNS TABLE (connection_id uuid, practice_id uuid, identity_uid text, assistant text, second_factor boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT c.id, c.practice_id, s.identity_uid, c.assistant, c.second_factor
      FROM assistant_tokens t
      JOIN assistant_connections c ON c.id = t.connection_id
      JOIN staff s ON s.id = c.staff_id
     WHERE t.token_hash = p_token_hash
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION assistant_connection_for_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION assistant_connection_for_token(text) TO app_runtime;

-- Ending every session of a login ends the assistants it connected, at every
-- Practice, and that runs with no Practice set.
-- +goose StatementBegin
CREATE FUNCTION end_assistant_connections(p_identity_uid text)
RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    DELETE FROM assistant_connections c USING staff s
     WHERE s.id = c.staff_id AND s.identity_uid = p_identity_uid
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION end_assistant_connections(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION end_assistant_connections(text) TO app_runtime;

-- +goose Down
DROP FUNCTION end_assistant_connections(text);
DROP FUNCTION assistant_connection_for_token(text);
ALTER TABLE practices DROP COLUMN assistants_off;
DROP TABLE assistant_suggestions;
DROP TABLE assistant_tokens;
DROP TABLE assistant_connections;
