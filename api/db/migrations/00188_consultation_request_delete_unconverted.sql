-- +goose Up
-- Practice deletion deletes the Consultation Requests that were never added
-- as a Client (#3177, ADR-0070). Erasure's cascade reaches Clients and
-- nothing else, and app_runtime holds no DELETE on consultation_requests or
-- on consultation_request_outbox (00187), so a Practice's finalization needs
-- a door of its own.
--
-- The door deletes for the Practice the session is already inside, and only
-- while that Practice stands pending deletion: the one moment
-- practicedeletion's finalize runs it, before practices.deleted_at is
-- stamped. A request that was added as a Client keeps its row, which holds
-- no detail once Erasure has nulled the message and the Client's own erasure
-- has run.
--
-- The outbox rows go first: consultation_request_outbox.request_id
-- references the request with no cascade.
-- ---------------------------------------------------------------------

-- +goose StatementBegin
CREATE FUNCTION consultation_requests_delete_unconverted() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_practice uuid := NULLIF(current_setting('app.current_practice_id', true), '')::uuid;
    v_deleted  integer;
BEGIN
    IF v_practice IS NULL
       OR NOT EXISTS (SELECT 1 FROM practices WHERE id = v_practice AND standing = 'pending_deletion') THEN
        RAISE EXCEPTION 'consultation_requests_delete_unconverted: the session is not inside a Practice pending deletion';
    END IF;

    DELETE FROM consultation_request_outbox o
     USING consultation_requests r
     WHERE o.request_id = r.id AND r.practice_id = v_practice AND r.client_id IS NULL;

    DELETE FROM consultation_requests
     WHERE practice_id = v_practice AND client_id IS NULL;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN v_deleted;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION consultation_requests_delete_unconverted() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consultation_requests_delete_unconverted() TO app_runtime;
