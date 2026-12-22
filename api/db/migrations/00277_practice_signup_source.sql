-- +goose Up
-- #1393: the UTM tags a Practice signed up with, written once at creation and read only by ops_monthly_credits.
ALTER TABLE practices
    ADD COLUMN utm_source text CHECK (char_length(utm_source) BETWEEN 1 AND 200),
    ADD COLUMN utm_medium text CHECK (char_length(utm_medium) BETWEEN 1 AND 200),
    ADD COLUMN utm_campaign text CHECK (char_length(utm_campaign) BETWEEN 1 AND 200),
    ADD COLUMN utm_content text CHECK (char_length(utm_content) BETWEEN 1 AND 200);

-- +goose StatementBegin
CREATE FUNCTION practices_utm_write_once() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF ROW(NEW.utm_source, NEW.utm_medium, NEW.utm_campaign, NEW.utm_content)
       IS DISTINCT FROM ROW(OLD.utm_source, OLD.utm_medium, OLD.utm_campaign, OLD.utm_content) THEN
        RAISE EXCEPTION 'a Practice''s signup source is written once, at creation';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER practices_utm_write_once BEFORE UPDATE ON practices
    FOR EACH ROW EXECUTE FUNCTION practices_utm_write_once();

DROP FUNCTION ops_monthly_credits(timestamptz, timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_monthly_credits(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (id uuid, name text, credits_bought integer, credits_spent integer, bought_before boolean, for_testing boolean,
               utm_source text, utm_medium text, utm_campaign text, utm_content text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.id, p.name, l.bought, l.spent, l.before, p.for_testing,
           p.utm_source, p.utm_medium, p.utm_campaign, p.utm_content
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
GRANT EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) TO ops_runtime;

-- +goose Down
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

REVOKE EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_monthly_credits(timestamptz, timestamptz) TO ops_runtime;

DROP TRIGGER practices_utm_write_once ON practices;
DROP FUNCTION practices_utm_write_once();
ALTER TABLE practices
    DROP COLUMN utm_source,
    DROP COLUMN utm_medium,
    DROP COLUMN utm_campaign,
    DROP COLUMN utm_content;
