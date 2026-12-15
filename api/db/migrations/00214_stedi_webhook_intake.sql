-- +goose Up
-- #3464, spec #3461: the clearinghouse's webhook endpoint. A delivery is
-- recorded once by its webhook-id, so a redelivery applies nothing twice
-- (stripe_webhook_events's shape, 00022: platform-level, no RLS, app_runtime
-- may only read and insert). webhook_arrivals learns the fifth route, and the
-- operator's per-route read lists it.
CREATE TABLE clearinghouse_webhook_events (
    event_id text PRIMARY KEY CHECK (char_length(event_id) <= 255),
    event_kind text NOT NULL CHECK (char_length(event_kind) <= 255),
    processed_at timestamptz NOT NULL
);

GRANT SELECT, INSERT ON clearinghouse_webhook_events TO app_runtime;

ALTER TABLE webhook_arrivals DROP CONSTRAINT webhook_arrivals_route_check;
ALTER TABLE webhook_arrivals ADD CONSTRAINT webhook_arrivals_route_check CHECK (route IN (
    'stripe_platform', 'stripe_connect', 'stripe_account', 'mailgun', 'stedi'
));

DROP FUNCTION ops_webhook_routes(timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_webhook_routes(p_since timestamptz)
RETURNS TABLE (route text, last_arrival_at timestamptz, signature_refused integer, livemode_refused integer,
               body_refused integer, payload_refused integer, refused integer, failed integer)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT r.route,
           max(w.arrived_at) FILTER (WHERE w.outcome IN ('accepted', 'dropped')),
           (count(w.id) FILTER (WHERE w.outcome = 'signature_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'livemode_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'body_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'payload_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'failed' AND w.arrived_at >= p_since))::integer
      FROM (VALUES ('stripe_platform'), ('stripe_connect'), ('stripe_account'), ('mailgun'), ('stedi')) AS r (route)
      LEFT JOIN webhook_arrivals w ON w.route = r.route
     GROUP BY r.route
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_webhook_routes(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_webhook_routes(timestamptz) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_webhook_routes(timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_webhook_routes(p_since timestamptz)
RETURNS TABLE (route text, last_arrival_at timestamptz, signature_refused integer, livemode_refused integer,
               body_refused integer, payload_refused integer, refused integer, failed integer)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT r.route,
           max(w.arrived_at) FILTER (WHERE w.outcome IN ('accepted', 'dropped')),
           (count(w.id) FILTER (WHERE w.outcome = 'signature_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'livemode_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'body_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'payload_refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'refused' AND w.arrived_at >= p_since))::integer,
           (count(w.id) FILTER (WHERE w.outcome = 'failed' AND w.arrived_at >= p_since))::integer
      FROM (VALUES ('stripe_platform'), ('stripe_connect'), ('stripe_account'), ('mailgun')) AS r (route)
      LEFT JOIN webhook_arrivals w ON w.route = r.route
     GROUP BY r.route
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_webhook_routes(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_webhook_routes(timestamptz) TO ops_runtime;

DELETE FROM webhook_arrivals WHERE route = 'stedi';
ALTER TABLE webhook_arrivals DROP CONSTRAINT webhook_arrivals_route_check;
ALTER TABLE webhook_arrivals ADD CONSTRAINT webhook_arrivals_route_check CHECK (route IN (
    'stripe_platform', 'stripe_connect', 'stripe_account', 'mailgun'
));
DROP TABLE clearinghouse_webhook_events;
