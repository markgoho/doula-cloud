-- +goose Up
-- #3600: registering a browser that is already subscribed for someone else
-- returned a 500. endpoint is UNIQUE (00008), so INSERT ... ON CONFLICT
-- (endpoint) DO UPDATE reaches the other owner's row, and
-- push_subscriptions' policies (00008) show a caller only her own rows, so
-- Postgres refuses the update. A browser shared by a Client and a Doula,
-- or by two Doulas, therefore could not register for the person now using
-- it, and the person before kept receiving her notifications on it.
--
-- The browser belongs to whoever registered it last. This function does the
-- upsert as the table's owner so it can reach the row, and is narrow in
-- three ways:
--
-- 1. Who the row goes to is not an argument. It is read from the session
--    the caller's own request already carries, with the same guards the
--    two policies in 00008 use: a Staff caller is current_staff_id() and
--    must not be inside a Client-portal request; a Client caller is
--    app.current_client_id and must not be inside a Practice request. A
--    caller can register a browser only for herself, never for another
--    owner.
-- 2. A row that belongs to someone else moves only when the caller presents
--    that browser's own keys, p256dh and auth, as well as its endpoint. The
--    endpoint is a capability URL only the browser and the push service
--    know, and the keys never leave the browser except to this endpoint, so
--    holding all three is what holding the subscription means. An
--    endpoint with other keys changes nothing and returns false.
-- 3. A row the caller already owns updates in place, so a browser that
--    rotated its keys still registers.
--
-- It returns whether a row now belongs to the caller; the handler answers
-- 409 on false. Granted to app_runtime alone, the way 00010 grants its
-- read function.
-- +goose StatementBegin
CREATE FUNCTION upsert_push_subscription(p_owner_type actor_type, p_endpoint text, p_p256dh_key text, p_auth_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_owner_id uuid;
    v_rows integer;
BEGIN
    v_owner_id := CASE
        WHEN p_owner_type = 'staff'
             AND NULLIF(current_setting('app.current_client_id', true), '') IS NULL
            THEN current_staff_id()
        WHEN p_owner_type = 'client'
             AND NULLIF(current_setting('app.current_practice_id', true), '') IS NULL
            THEN NULLIF(current_setting('app.current_client_id', true), '')::uuid
    END;
    IF v_owner_id IS NULL THEN
        RAISE EXCEPTION 'upsert_push_subscription: no % caller in this session', p_owner_type;
    END IF;

    INSERT INTO push_subscriptions AS ps (owner_type, owner_id, endpoint, p256dh_key, auth_key)
    VALUES (p_owner_type, v_owner_id, p_endpoint, p_p256dh_key, p_auth_key)
    ON CONFLICT (endpoint) DO UPDATE SET
        owner_type = excluded.owner_type,
        owner_id = excluded.owner_id,
        p256dh_key = excluded.p256dh_key,
        auth_key = excluded.auth_key
    WHERE (ps.owner_type = excluded.owner_type AND ps.owner_id = excluded.owner_id)
       OR (ps.p256dh_key, ps.auth_key) = (excluded.p256dh_key, excluded.auth_key);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN v_rows > 0;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION upsert_push_subscription(actor_type, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION upsert_push_subscription(actor_type, text, text, text) TO app_runtime;

-- +goose Down
DROP FUNCTION upsert_push_subscription(actor_type, text, text, text);
