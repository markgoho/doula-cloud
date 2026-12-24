-- +goose Up
-- #2732: Flags turn work on or off with no deploy, and a Segment is a named
-- list of Practices a Flag can be on for. The Flags themselves are declared
-- in api/internal/flag; these tables hold only which are on, so flag_key
-- references no table. No role holds a grant on any of them: doula-api asks
-- flags_on_for_practice, and ops reads and writes through its own functions
-- (ADR-0062).

CREATE TABLE flags (
    flag_key text PRIMARY KEY,
    on_for_everyone boolean NOT NULL
);

CREATE TABLE flag_practices (
    flag_key text NOT NULL,
    practice_id uuid NOT NULL REFERENCES practices (id),
    PRIMARY KEY (flag_key, practice_id)
);
CREATE INDEX flag_practices_practice_id_idx ON flag_practices (practice_id);

CREATE TABLE segments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX segments_name_idx ON segments (lower(name));

CREATE TABLE segment_practices (
    segment_id uuid NOT NULL REFERENCES segments (id) ON DELETE CASCADE,
    practice_id uuid NOT NULL REFERENCES practices (id),
    PRIMARY KEY (segment_id, practice_id)
);
CREATE INDEX segment_practices_practice_id_idx ON segment_practices (practice_id);

CREATE TABLE flag_segments (
    flag_key text NOT NULL,
    segment_id uuid NOT NULL REFERENCES segments (id),
    PRIMARY KEY (flag_key, segment_id)
);
CREATE INDEX flag_segments_segment_id_idx ON flag_segments (segment_id);

-- Every key that is on for the Practice: for everyone, by name, or through
-- a Segment.
-- +goose StatementBegin
CREATE FUNCTION flags_on_for_practice(p_practice_id uuid)
RETURNS TABLE (flag_key text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT f.flag_key FROM flags f WHERE f.on_for_everyone
    UNION
    SELECT fp.flag_key FROM flag_practices fp WHERE fp.practice_id = p_practice_id
    UNION
    SELECT fs.flag_key
      FROM flag_segments fs
      JOIN segment_practices sp ON sp.segment_id = fs.segment_id
     WHERE sp.practice_id = p_practice_id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_flag_everyone()
RETURNS TABLE (flag_key text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT f.flag_key FROM flags f WHERE f.on_for_everyone
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_flag_practices()
RETURNS TABLE (flag_key text, practice_id uuid, name text, deleted boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT fp.flag_key, p.id, p.name, p.standing = 'deleted'
      FROM flag_practices fp JOIN practices p ON p.id = fp.practice_id
     ORDER BY lower(p.name), p.id
$$;
-- +goose StatementEnd

-- Every Segment, with the keys of the Flags that list it.
-- +goose StatementBegin
CREATE FUNCTION ops_segments()
RETURNS TABLE (id uuid, name text, practice_count integer, flag_keys jsonb)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT s.id, s.name,
           (SELECT count(*)::integer FROM segment_practices sp WHERE sp.segment_id = s.id),
           (SELECT COALESCE(jsonb_agg(fs.flag_key ORDER BY fs.flag_key), '[]') FROM flag_segments fs WHERE fs.segment_id = s.id)
      FROM segments s
     ORDER BY lower(s.name)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_segment_practices(p_segment_id uuid)
RETURNS TABLE (practice_id uuid, name text, deleted boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, p.standing = 'deleted'
      FROM segment_practices sp JOIN practices p ON p.id = sp.practice_id
     WHERE sp.segment_id = p_segment_id
     ORDER BY lower(p.name), p.id
$$;
-- +goose StatementEnd

-- Each write answers false when there was nothing to change.
-- +goose StatementBegin
CREATE FUNCTION ops_set_flag_everyone(p_flag_key text, p_on boolean)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT p_on THEN
        UPDATE flags SET on_for_everyone = false WHERE flag_key = p_flag_key AND on_for_everyone;
        RETURN FOUND;
    END IF;
    INSERT INTO flags (flag_key, on_for_everyone) VALUES (p_flag_key, true)
    ON CONFLICT (flag_key) DO UPDATE SET on_for_everyone = true WHERE NOT flags.on_for_everyone;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_set_flag_practice(p_flag_key text, p_practice_id uuid, p_on boolean)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_on THEN
        INSERT INTO flag_practices (flag_key, practice_id) VALUES (p_flag_key, p_practice_id) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM flag_practices WHERE flag_key = p_flag_key AND practice_id = p_practice_id;
    END IF;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_set_flag_segment(p_flag_key text, p_segment_id uuid, p_on boolean)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_on THEN
        INSERT INTO flag_segments (flag_key, segment_id) VALUES (p_flag_key, p_segment_id) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM flag_segments WHERE flag_key = p_flag_key AND segment_id = p_segment_id;
    END IF;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- The new Segment's id, or NULL when the name is taken.
-- +goose StatementBegin
CREATE FUNCTION ops_create_segment(p_name text)
RETURNS uuid
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    INSERT INTO segments (name) VALUES (p_name) ON CONFLICT DO NOTHING RETURNING id
$$;
-- +goose StatementEnd

-- False when another Segment has the name.
-- +goose StatementBegin
CREATE FUNCTION ops_rename_segment(p_segment_id uuid, p_name text)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE segments SET name = p_name WHERE id = p_segment_id;
    RETURN FOUND;
EXCEPTION WHEN unique_violation THEN
    RETURN false;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_set_segment_practice(p_segment_id uuid, p_practice_id uuid, p_in boolean)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_in THEN
        INSERT INTO segment_practices (segment_id, practice_id) VALUES (p_segment_id, p_practice_id) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM segment_practices WHERE segment_id = p_segment_id AND practice_id = p_practice_id;
    END IF;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- False when a Flag in p_registered_keys lists the Segment. A row left by a
-- Flag that is no longer registered holds nothing back, since no screen could
-- remove it. The lock makes a Flag that is taking the Segment up wait.
-- +goose StatementBegin
CREATE FUNCTION ops_delete_segment(p_segment_id uuid, p_registered_keys text[])
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    PERFORM 1 FROM segments WHERE id = p_segment_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM flag_segments WHERE segment_id = p_segment_id AND flag_key = ANY (p_registered_keys)) THEN
        RETURN false;
    END IF;
    DELETE FROM flag_segments WHERE segment_id = p_segment_id;
    DELETE FROM segments WHERE id = p_segment_id;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION flags_on_for_practice(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_flag_everyone() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_flag_practices() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_segments() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_segment_practices(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_set_flag_everyone(text, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_set_flag_practice(text, uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_set_flag_segment(text, uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_create_segment(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_rename_segment(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_set_segment_practice(uuid, uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_delete_segment(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION flags_on_for_practice(uuid) TO app_runtime;
GRANT EXECUTE ON FUNCTION ops_flag_everyone() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_flag_practices() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_segments() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_segment_practices(uuid) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_set_flag_everyone(text, boolean) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_set_flag_practice(text, uuid, boolean) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_set_flag_segment(text, uuid, boolean) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_create_segment(text) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_rename_segment(uuid, text) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_set_segment_practice(uuid, uuid, boolean) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_delete_segment(uuid, text[]) TO ops_runtime;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent', 'flag_everyone_changed', 'flag_practice_changed', 'flag_segment_changed', 'segment_created', 'segment_renamed', 'segment_practice_changed', 'segment_deleted'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded', 'clearinghouse_notice_sent')) NOT VALID;

DROP FUNCTION ops_delete_segment(uuid, text[]);
DROP FUNCTION ops_set_segment_practice(uuid, uuid, boolean);
DROP FUNCTION ops_rename_segment(uuid, text);
DROP FUNCTION ops_create_segment(text);
DROP FUNCTION ops_set_flag_segment(text, uuid, boolean);
DROP FUNCTION ops_set_flag_practice(text, uuid, boolean);
DROP FUNCTION ops_set_flag_everyone(text, boolean);
DROP FUNCTION ops_segment_practices(uuid);
DROP FUNCTION ops_segments();
DROP FUNCTION ops_flag_practices();
DROP FUNCTION ops_flag_everyone();
DROP FUNCTION flags_on_for_practice(uuid);
DROP TABLE flag_segments;
DROP TABLE segment_practices;
DROP TABLE segments;
DROP TABLE flag_practices;
DROP TABLE flags;
