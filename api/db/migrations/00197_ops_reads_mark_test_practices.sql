-- +goose Up
-- #3400, #3208: the monthly Credits read and the dormant-Practices list
-- say which Practice is for testing (00195), so ops can keep it visible,
-- marked as the Practice list marks it, and leave it out of what it counts.

-- 00154's ops_monthly_credits, restated in full with the Practice's mark.
DROP FUNCTION ops_monthly_credits(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_monthly_credits(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (id uuid, name text, credits_bought integer, credits_spent integer, bought_before boolean, for_testing boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, l.bought, l.spent, l.before, p.for_testing
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity) FILTER (WHERE c.origin = 'purchase' AND c.created_at >= p_start), 0)::integer AS bought,
                  (count(*) FILTER (WHERE c.origin = 'consumption' AND c.created_at >= p_start))::integer AS spent,
                  COALESCE(bool_or(c.origin = 'purchase' AND c.created_at < p_start), false) AS before
             FROM credit_ledger c
            WHERE c.practice_id = p.id AND c.origin IN ('purchase', 'consumption') AND c.created_at < p_end
     ) l
     WHERE p.created_at < p_end
       AND (p.deleted_at IS NULL OR p.deleted_at >= p_start)
     ORDER BY p.name, p.id
$$;
-- +goose StatementEnd

-- 00155's ops_dormant_practices, restated in full with the Practice's mark.
DROP FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_dormant_practices(p_not_seen_since timestamptz, p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (id uuid, name text, signed_up_at timestamptz, balance integer, last_contact_at timestamptz, for_testing boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, p.created_at, l.held, m.last_contact, p.for_testing
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity), 0)::integer AS held
             FROM credit_ledger c WHERE c.practice_id = p.id
     ) l
     CROSS JOIN LATERAL (
           SELECT max(s.last_active_at) AS last_contact
             FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
            WHERE pm.practice_id = p.id
     ) m
     WHERE l.held > 0
       AND (m.last_contact IS NULL OR m.last_contact <= p_not_seen_since)
       AND (p_after_at IS NULL OR (p.created_at, p.id) < (p_after_at, p_after_id))
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_dormant_practices(p_not_seen_since timestamptz, p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (id uuid, name text, signed_up_at timestamptz, balance integer, last_contact_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, p.created_at, l.held, m.last_contact
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity), 0)::integer AS held
             FROM credit_ledger c WHERE c.practice_id = p.id
     ) l
     CROSS JOIN LATERAL (
           SELECT max(s.last_active_at) AS last_contact
             FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
            WHERE pm.practice_id = p.id
     ) m
     WHERE l.held > 0
       AND (m.last_contact IS NULL OR m.last_contact <= p_not_seen_since)
       AND (p_after_at IS NULL OR (p.created_at, p.id) < (p_after_at, p_after_id))
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd

DROP FUNCTION ops_monthly_credits(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_monthly_credits(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (id uuid, name text, credits_bought integer, credits_spent integer, bought_before boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, l.bought, l.spent, l.before
      FROM practices p
     CROSS JOIN LATERAL (
           SELECT COALESCE(sum(c.quantity) FILTER (WHERE c.origin = 'purchase' AND c.created_at >= p_start), 0)::integer AS bought,
                  (count(*) FILTER (WHERE c.origin = 'consumption' AND c.created_at >= p_start))::integer AS spent,
                  COALESCE(bool_or(c.origin = 'purchase' AND c.created_at < p_start), false) AS before
             FROM credit_ledger c
            WHERE c.practice_id = p.id AND c.origin IN ('purchase', 'consumption') AND c.created_at < p_end
     ) l
     WHERE p.created_at < p_end
       AND (p.deleted_at IS NULL OR p.deleted_at >= p_start)
     ORDER BY p.name, p.id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) TO ops_runtime;
GRANT EXECUTE ON FUNCTION ops_dormant_practices(timestamptz, timestamptz, uuid, integer) TO ops_runtime;
