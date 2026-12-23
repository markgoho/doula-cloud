-- +goose Up
-- #4229: a Client's act on her Contract takes the share locks its Activity
-- entry will need, on her Practice and then on her own record, before it locks
-- the Contract. Erasure takes them in that order, so the two take turns
-- instead of deadlocking.
--
-- SECURITY DEFINER because a row lock needs an UPDATE policy, and a Client has
-- none on clients. It names no row to its caller, returns nothing, and reaches
-- only the record app.current_client_id already names.
-- +goose StatementBegin
CREATE FUNCTION client_hold_own_record()
RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    self uuid := NULLIF(current_setting('app.current_client_id', true), '')::uuid;
BEGIN
    PERFORM 1 FROM practices WHERE id = (SELECT practice_id FROM clients WHERE id = self) FOR KEY SHARE;
    PERFORM 1 FROM clients WHERE id = self FOR KEY SHARE;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION client_hold_own_record() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION client_hold_own_record() TO app_runtime;

-- +goose Down
DROP FUNCTION client_hold_own_record();
