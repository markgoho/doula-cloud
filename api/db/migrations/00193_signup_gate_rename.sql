-- +goose Up
-- #3137: the founder is not running a pilot (2026-12-10), and the gate that
-- holds signup closed stays after Beta ends, so it is the signup gate and
-- its allowlist is the signup allowlist. Tables, constraints, functions
-- and the operator act values take the new name; 00125, 00158, 00159 and
-- 00163 are applied and stay as written.

ALTER TABLE pilot_allowlist RENAME TO signup_allowlist;
ALTER TABLE pilot_gate RENAME TO signup_gate;

ALTER TABLE signup_allowlist RENAME CONSTRAINT pilot_allowlist_pkey TO signup_allowlist_pkey;
ALTER TABLE signup_allowlist RENAME CONSTRAINT pilot_allowlist_address_is_normalized TO signup_allowlist_address_is_normalized;
ALTER TABLE signup_allowlist RENAME CONSTRAINT pilot_allowlist_operator_act TO signup_allowlist_operator_act;
ALTER TABLE signup_gate RENAME CONSTRAINT pilot_gate_pkey TO signup_gate_pkey;
ALTER TABLE signup_gate RENAME CONSTRAINT pilot_gate_one_row TO signup_gate_one_row;
ALTER TABLE signup_gate RENAME CONSTRAINT pilot_gate_act_opened_it TO signup_gate_act_opened_it;

-- A SQL function body is stored as text, so each function that names a
-- renamed table is dropped and created again under its new name. Grants
-- are repeated exactly as 00125, 00158, 00159 and 00163 gave them.

DROP FUNCTION pilot_admits(text);
DROP FUNCTION ops_pilot_address_added_at(text);
DROP FUNCTION ops_add_pilot_address(text, uuid, timestamptz);
DROP FUNCTION ops_pilot_gate_opened_at();
DROP FUNCTION ops_open_pilot_gate(uuid, timestamptz);
DROP FUNCTION ops_pilot_gate();
DROP FUNCTION ops_pilot_allowlist(integer);

-- +goose StatementBegin
CREATE FUNCTION signup_admits(p_address text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM signup_gate WHERE opened_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM signup_allowlist WHERE address = p_address);
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_signup_address_added_at(p_address text)
RETURNS TABLE (added_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT a.added_at FROM signup_allowlist a WHERE a.address = p_address
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_add_signup_address(p_address text, p_operator_act_id uuid, p_added_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO signup_allowlist (address, operator_act_id, added_at)
    VALUES (p_address, p_operator_act_id, p_added_at)
    ON CONFLICT (address) DO NOTHING;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_signup_gate_opened_at()
RETURNS timestamptz
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT g.opened_at FROM signup_gate g
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_open_signup_gate(p_operator_act_id uuid, p_opened_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE signup_gate SET operator_act_id = p_operator_act_id, opened_at = p_opened_at
     WHERE opened_at IS NULL;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_signup_gate()
RETURNS TABLE (opened_at timestamptz, opened_by text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT g.opened_at, o.name
      FROM signup_gate g
      LEFT JOIN operator_acts a ON a.id = g.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_signup_allowlist(p_limit integer)
RETURNS TABLE (address text, added_at timestamptz, added_by text, total bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT l.address, l.added_at, o.name, count(*) OVER ()
      FROM signup_allowlist l
      LEFT JOIN operator_acts a ON a.id = l.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
     ORDER BY l.added_at DESC, l.address
     LIMIT p_limit
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION signup_admits(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_address_added_at(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_add_signup_address(text, uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_gate_opened_at() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_open_signup_gate(uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_gate() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_allowlist(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION signup_admits(text) TO app_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_address_added_at(text) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_add_signup_address(text, uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_gate_opened_at() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_open_signup_gate(uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_gate() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_allowlist(integer) TO ops_runtime;

-- The two operator act values. operator_acts refuses UPDATE, so the refusal
-- is lifted for these statements only, and the values already recorded take
-- the new names with their rows otherwise untouched.
ALTER TABLE operator_acts DISABLE TRIGGER operator_acts_refuse_update_delete;
UPDATE operator_acts SET action = 'signup_address_added' WHERE action = 'pilot_address_added';
UPDATE operator_acts SET action = 'signup_gate_opened' WHERE action = 'pilot_gate_opened';
ALTER TABLE operator_acts ENABLE TRIGGER operator_acts_refuse_update_delete;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts DISABLE TRIGGER operator_acts_refuse_update_delete;
UPDATE operator_acts SET action = 'pilot_address_added' WHERE action = 'signup_address_added';
UPDATE operator_acts SET action = 'pilot_gate_opened' WHERE action = 'signup_gate_opened';
ALTER TABLE operator_acts ENABLE TRIGGER operator_acts_refuse_update_delete;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'pilot_address_added', 'pilot_gate_opened', 'legal_version_published', 'staff_lookup')) NOT VALID;

DROP FUNCTION ops_signup_allowlist(integer);
DROP FUNCTION ops_signup_gate();
DROP FUNCTION ops_open_signup_gate(uuid, timestamptz);
DROP FUNCTION ops_signup_gate_opened_at();
DROP FUNCTION ops_add_signup_address(text, uuid, timestamptz);
DROP FUNCTION ops_signup_address_added_at(text);
DROP FUNCTION signup_admits(text);

ALTER TABLE signup_gate RENAME CONSTRAINT signup_gate_act_opened_it TO pilot_gate_act_opened_it;
ALTER TABLE signup_gate RENAME CONSTRAINT signup_gate_one_row TO pilot_gate_one_row;
ALTER TABLE signup_gate RENAME CONSTRAINT signup_gate_pkey TO pilot_gate_pkey;
ALTER TABLE signup_allowlist RENAME CONSTRAINT signup_allowlist_operator_act TO pilot_allowlist_operator_act;
ALTER TABLE signup_allowlist RENAME CONSTRAINT signup_allowlist_address_is_normalized TO pilot_allowlist_address_is_normalized;
ALTER TABLE signup_allowlist RENAME CONSTRAINT signup_allowlist_pkey TO pilot_allowlist_pkey;
ALTER TABLE signup_gate RENAME TO pilot_gate;
ALTER TABLE signup_allowlist RENAME TO pilot_allowlist;

-- +goose StatementBegin
CREATE FUNCTION pilot_admits(p_address text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM pilot_gate WHERE opened_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM pilot_allowlist WHERE address = p_address);
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_pilot_address_added_at(p_address text)
RETURNS TABLE (added_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT a.added_at FROM pilot_allowlist a WHERE a.address = p_address
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_add_pilot_address(p_address text, p_operator_act_id uuid, p_added_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO pilot_allowlist (address, operator_act_id, added_at)
    VALUES (p_address, p_operator_act_id, p_added_at)
    ON CONFLICT (address) DO NOTHING;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_pilot_gate_opened_at()
RETURNS timestamptz
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT g.opened_at FROM pilot_gate g
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_open_pilot_gate(p_operator_act_id uuid, p_opened_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE pilot_gate SET operator_act_id = p_operator_act_id, opened_at = p_opened_at
     WHERE opened_at IS NULL;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_pilot_gate()
RETURNS TABLE (opened_at timestamptz, opened_by text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT g.opened_at, o.name
      FROM pilot_gate g
      LEFT JOIN operator_acts a ON a.id = g.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_pilot_allowlist(p_limit integer)
RETURNS TABLE (address text, added_at timestamptz, added_by text, total bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT l.address, l.added_at, o.name, count(*) OVER ()
      FROM pilot_allowlist l
      LEFT JOIN operator_acts a ON a.id = l.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
     ORDER BY l.added_at DESC, l.address
     LIMIT p_limit
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION pilot_admits(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_pilot_address_added_at(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_add_pilot_address(text, uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_pilot_gate_opened_at() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_open_pilot_gate(uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_pilot_gate() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_pilot_allowlist(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pilot_admits(text) TO app_runtime;
GRANT EXECUTE ON FUNCTION ops_pilot_address_added_at(text) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_add_pilot_address(text, uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_pilot_gate_opened_at() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_open_pilot_gate(uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_pilot_gate() TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_pilot_allowlist(integer) TO ops_runtime;
