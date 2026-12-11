-- +goose Up
-- Notification, expiry and the rate-limit sweep for a Consultation Request
-- (#3176, ADR-0070).
--
-- The enum label is the reason a notification is skipped when the same
-- person was already told about the same Practice inside the hour. Postgres
-- refuses to use a new label in the transaction that adds it, and nothing
-- below does.
ALTER TYPE outbox_skip_reason ADD VALUE 'hourly_cap';

-- The send-time cap reads the rows a recipient was already mailed.
CREATE INDEX consultation_request_outbox_sent
    ON consultation_request_outbox (staff_id, sent_at)
    WHERE status = 'sent';

-- ---------------------------------------------------------------------
-- consultation_request_expire: the 90-day sweep's one UPDATE.
--
-- app_runtime holds UPDATE on consultation_requests, but only inside one
-- Practice's session, and the sweep reaches every Practice. So the door is
-- a definer function that refuses a transaction without the drain's worker
-- door, in sweep_webhook_arrivals's (00151) shape. It writes exactly the
-- shape consultation_requests_state_shape asks of 'expired' and returns the
-- rows it expired, so the caller records each one's activity row.
-- ---------------------------------------------------------------------

-- +goose StatementBegin
CREATE FUNCTION consultation_request_expire(p_received_before timestamptz, p_now timestamptz)
RETURNS TABLE (expired_id uuid, expired_practice_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'consultation requests are expired only by the scheduled sweep';
    END IF;

    RETURN QUERY
    UPDATE consultation_requests r
       SET state = 'expired',
           decided_at = p_now,
           details_removed_at = p_now,
           decided_by_staff_id = NULL,
           name = NULL,
           email = NULL,
           phone = NULL,
           message = NULL,
           dedupe_digest = NULL
     WHERE r.state = 'waiting' AND r.received_at <= p_received_before
    RETURNING r.id, r.practice_id;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION consultation_request_expire(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consultation_request_expire(timestamptz, timestamptz) TO app_runtime;

-- ---------------------------------------------------------------------
-- sweep_consultation_request_rate_limits: this endpoint's counters and
-- refusals, which hold a raw IP address, deleted once they are old.
--
-- rate_limit_buckets and rate_limit_refusals grant app_runtime no DELETE
-- (00060). Rather than widen either grant for every endpoint, a definer
-- function behind the worker door deletes only the rows of the three
-- consultation_request_* endpoints. Their bucket keys read
-- '<endpoint>:ip:<address>' and 'consultation_request_practice_hour:slug:
-- <slug>', and their refusals carry the endpoint name.
-- ---------------------------------------------------------------------

-- +goose StatementBegin
CREATE FUNCTION sweep_consultation_request_rate_limits(p_before timestamptz)
RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_buckets bigint;
    v_refusals bigint;
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'consultation request rate limits are swept only by the scheduled sweep';
    END IF;

    DELETE FROM rate_limit_buckets
     WHERE key LIKE 'consultation\_request\_%' AND window_start < p_before;
    GET DIAGNOSTICS v_buckets = ROW_COUNT;

    DELETE FROM rate_limit_refusals
     WHERE endpoint LIKE 'consultation\_request\_%' AND created_at < p_before;
    GET DIAGNOSTICS v_refusals = ROW_COUNT;

    RETURN v_buckets + v_refusals;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION sweep_consultation_request_rate_limits(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sweep_consultation_request_rate_limits(timestamptz) TO app_runtime;

-- +goose Down
-- The 'hourly_cap' label stays: Postgres has no ALTER TYPE ... DROP VALUE,
-- and an unused label does no harm.
DROP FUNCTION sweep_consultation_request_rate_limits(timestamptz);
DROP FUNCTION consultation_request_expire(timestamptz, timestamptz);
DROP INDEX consultation_request_outbox_sent;
