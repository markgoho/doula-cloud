-- +goose Up
-- #3364: a Platform operator marks a Practice for testing, and unmarks it,
-- from ops; and an address the operator lets onto the signup allowlist
-- "for testing" signs up a Practice that is for testing from its first row.

ALTER TABLE signup_allowlist ADD COLUMN for_testing boolean NOT NULL DEFAULT false;

-- Asked by signup whether or not the gate is open: an open gate admits
-- everyone, but an address let in for testing still makes a test Practice.
-- +goose StatementBegin
CREATE FUNCTION signup_for_testing(p_address text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM signup_allowlist WHERE address = p_address AND for_testing);
$$;
-- +goose StatementEnd

DROP FUNCTION ops_add_signup_address(text, uuid, timestamptz);
DROP FUNCTION ops_signup_allowlist(integer);

-- +goose StatementBegin
CREATE FUNCTION ops_add_signup_address(p_address text, p_for_testing boolean, p_operator_act_id uuid, p_added_at timestamptz)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO signup_allowlist (address, for_testing, operator_act_id, added_at)
    VALUES (p_address, p_for_testing, p_operator_act_id, p_added_at)
    ON CONFLICT (address) DO NOTHING;
    RETURN FOUND;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ops_signup_allowlist(p_limit integer)
RETURNS TABLE (address text, for_testing boolean, added_at timestamptz, added_by text, total bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT l.address, l.for_testing, l.added_at, o.name, count(*) OVER ()
      FROM signup_allowlist l
      LEFT JOIN operator_acts a ON a.id = l.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
     ORDER BY l.added_at DESC, l.address
     LIMIT p_limit
$$;
-- +goose StatementEnd

-- The check page's read: a Practice that can still act, and its mark.
-- +goose StatementBegin
CREATE FUNCTION ops_practice_for_testing(p_practice_id uuid)
RETURNS TABLE (practice_name text, for_testing boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.name, p.for_testing FROM practices p
     WHERE p.id = p_practice_id AND p.standing <> 'deleted'
$$;
-- +goose StatementEnd

-- Changes the mark and queues a site rebuild in one statement's
-- transaction, so the Practice's pages leave or return without waiting
-- for the nightly build. False when there was nothing to change.
-- +goose StatementBegin
CREATE FUNCTION ops_set_practice_for_testing(p_practice_id uuid, p_for_testing boolean)
RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE practices SET for_testing = p_for_testing
     WHERE id = p_practice_id AND for_testing <> p_for_testing AND standing <> 'deleted';
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO site_build_outbox (practice_id) VALUES (p_practice_id);
    RETURN true;
END
$$;
-- +goose StatementEnd

-- 00172's ops_practice_list, restated in full with the Practice's mark.
DROP FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_practice_list(p_deleted boolean, p_now timestamptz, p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (
    id uuid, name text, signed_up_at timestamptz, owners jsonb, staff_count integer,
    connected boolean, card_payments_status text, payouts_status text,
    requirements_due jsonb, connect_updated_at timestamptz,
    credits_held integer, engagements_started integer,
    grant_credits integer, grant_given_by text, grant_given_at timestamptz,
    standing text, deletion_requested_at timestamptz, deletion_finalize_at timestamptz, deleted_at timestamptz,
    open_feedback integer, for_testing boolean
)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, p.created_at, m.owners, m.staff_count,
           p.stripe_connect_account_id IS NOT NULL, p.stripe_connect_card_payments_status,
           p.stripe_connect_payouts_status, to_jsonb(p.stripe_connect_requirements_due), p.stripe_connect_status_updated_at,
           l.held, l.started, g.quantity, o.name, g.created_at,
           practice_standing_at(p.standing, p.deletion_finalize_at, p_now),
           p.deletion_requested_at, p.deletion_finalize_at, p.deleted_at,
           f.n, p.for_testing
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT count(*)::integer AS staff_count,
                  COALESCE(jsonb_agg(jsonb_build_object('name', btrim(s.first_name || ' ' || s.last_name), 'email', s.email)
                               ORDER BY s.last_name, s.first_name, s.id) FILTER (WHERE 'owner' = ANY (pm.roles)), '[]') AS owners
             FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
            WHERE pm.practice_id = p.id
     ) m
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity), 0)::integer AS held,
                  (count(*) FILTER (WHERE c.origin = 'consumption'))::integer AS started
             FROM credit_ledger c WHERE c.practice_id = p.id
     ) l
      LEFT JOIN credit_ledger g ON g.practice_id = p.id AND g.origin = 'founding_grant'
      LEFT JOIN operator_acts a ON a.id = g.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
     CROSS JOIN LATERAL (
           SELECT count(*)::integer AS n FROM feedback fb WHERE fb.practice_id = p.id
     ) f
     WHERE (p.standing = 'deleted') = p_deleted
       AND (p_after_at IS NULL OR (p.created_at, p.id) < (p_after_at, p_after_id))
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION signup_for_testing(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_add_signup_address(text, boolean, uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_allowlist(integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_practice_for_testing(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_set_practice_for_testing(uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION signup_for_testing(text) TO app_runtime;
GRANT EXECUTE ON FUNCTION ops_add_signup_address(text, boolean, uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_allowlist(integer) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_practice_for_testing(uuid) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_set_practice_for_testing(uuid, boolean) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer) TO ops_runtime;

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup')) NOT VALID;

DROP FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_practice_list(p_deleted boolean, p_now timestamptz, p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (
    id uuid, name text, signed_up_at timestamptz, owners jsonb, staff_count integer,
    connected boolean, card_payments_status text, payouts_status text,
    requirements_due jsonb, connect_updated_at timestamptz,
    credits_held integer, engagements_started integer,
    grant_credits integer, grant_given_by text, grant_given_at timestamptz,
    standing text, deletion_requested_at timestamptz, deletion_finalize_at timestamptz, deleted_at timestamptz,
    open_feedback integer
)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, p.created_at, m.owners, m.staff_count,
           p.stripe_connect_account_id IS NOT NULL, p.stripe_connect_card_payments_status,
           p.stripe_connect_payouts_status, to_jsonb(p.stripe_connect_requirements_due), p.stripe_connect_status_updated_at,
           l.held, l.started, g.quantity, o.name, g.created_at,
           practice_standing_at(p.standing, p.deletion_finalize_at, p_now),
           p.deletion_requested_at, p.deletion_finalize_at, p.deleted_at,
           f.n
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT count(*)::integer AS staff_count,
                  COALESCE(jsonb_agg(jsonb_build_object('name', btrim(s.first_name || ' ' || s.last_name), 'email', s.email)
                               ORDER BY s.last_name, s.first_name, s.id) FILTER (WHERE 'owner' = ANY (pm.roles)), '[]') AS owners
             FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
            WHERE pm.practice_id = p.id
     ) m
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity), 0)::integer AS held,
                  (count(*) FILTER (WHERE c.origin = 'consumption'))::integer AS started
             FROM credit_ledger c WHERE c.practice_id = p.id
     ) l
      LEFT JOIN credit_ledger g ON g.practice_id = p.id AND g.origin = 'founding_grant'
      LEFT JOIN operator_acts a ON a.id = g.operator_act_id
      LEFT JOIN operators o ON o.id = a.operator_id
     CROSS JOIN LATERAL (
           SELECT count(*)::integer AS n FROM feedback fb WHERE fb.practice_id = p.id
     ) f
     WHERE (p.standing = 'deleted') = p_deleted
       AND (p_after_at IS NULL OR (p.created_at, p.id) < (p_after_at, p_after_id))
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_practice_list(boolean, timestamptz, timestamptz, uuid, integer) TO ops_runtime;

DROP FUNCTION ops_set_practice_for_testing(uuid, boolean);
DROP FUNCTION ops_practice_for_testing(uuid);
DROP FUNCTION ops_signup_allowlist(integer);
DROP FUNCTION ops_add_signup_address(text, boolean, uuid, timestamptz);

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

REVOKE EXECUTE ON FUNCTION ops_add_signup_address(text, uuid, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_signup_allowlist(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_add_signup_address(text, uuid, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_signup_allowlist(integer) TO ops_runtime;

DROP FUNCTION signup_for_testing(text);
ALTER TABLE signup_allowlist DROP COLUMN for_testing;
