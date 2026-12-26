-- +goose Up
-- ADR-0090: more care for the same birth is added to the Contract that is
-- there, so it needs no second Engagement and no second Credit. An addition
-- to a Contract sold by the hour keeps that Contract's rates. Any other
-- signed Contract takes hours at a rate of their own, or care at one price,
-- which says in words what it is.
ALTER TABLE contract_added_hours
    ALTER COLUMN minutes DROP NOT NULL,
    ALTER COLUMN hourly_cents DROP NOT NULL,
    ADD COLUMN description text;
ALTER TABLE contract_added_hours DROP CONSTRAINT contract_added_hours_shape;
ALTER TABLE contract_added_hours ADD CONSTRAINT contract_added_hours_shape CHECK (
    CASE WHEN description IS NULL THEN
        minutes IS NOT NULL AND hourly_cents IS NOT NULL
        AND (overnight_minutes IS NULL) = (overnight_hourly_cents IS NULL)
        AND minutes + COALESCE(overnight_minutes, 0) > 0
    ELSE
        btrim(description) <> '' AND char_length(description) <= 200
        AND num_nonnulls(minutes, overnight_minutes, hourly_cents, overnight_hourly_cents) = 0
    END
);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contract_added_hours_fit_contract() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM contracts c JOIN engagements e ON e.id = c.engagement_id
         WHERE c.id = NEW.contract_id AND c.status = 'signed'
           AND e.id = NEW.engagement_id AND e.practice_id = NEW.practice_id
           AND (c.hourly_cents IS NULL
                OR (c.hourly_cents IS NOT DISTINCT FROM NEW.hourly_cents
                    AND c.overnight_hourly_cents IS NOT DISTINCT FROM NEW.overnight_hourly_cents))
           AND c.amount_cents = NEW.contract_amount_before_cents
    ) THEN
        RAISE EXCEPTION 'care is added to a signed Contract, at its price now and, where it is sold by the hour, at its own rates';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

ALTER TABLE contracts DROP CONSTRAINT contracts_amount_agrees_with_hours;
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    added_cents >= 0
    AND (hourly_cents IS NULL
         OR abs((amount_cents - added_cents) * 60
                - postpartum_minutes * hourly_cents
                - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60)
);

-- Daytime and overnight are told apart only where every part of what was
-- bought tells them apart. Otherwise it is one count of hours.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagement_hours_bought(target_engagement_id uuid)
RETURNS TABLE (minutes bigint, overnight_minutes bigint, tells_overnight boolean, included boolean)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT b.minutes + CASE WHEN b.tells_overnight THEN 0 ELSE b.overnight_minutes END,
           CASE WHEN b.tells_overnight THEN b.overnight_minutes ELSE 0 END,
           b.tells_overnight, b.included
    FROM (
        SELECT COALESCE(c.postpartum_minutes, 0) + a.minutes AS minutes,
               COALESCE(c.overnight_minutes, 0) + a.overnight_minutes AS overnight_minutes,
               (c.postpartum_minutes IS NULL OR c.overnight_hourly_cents IS NOT NULL) AND a.all_tell AS tells_overnight,
               c.hourly_cents IS NULL AS included
        FROM engagements e
        JOIN contracts c ON c.engagement_id = e.id
        CROSS JOIN LATERAL (
            SELECT COALESCE(sum(h.minutes), 0)::bigint AS minutes, COALESCE(sum(h.overnight_minutes), 0)::bigint AS overnight_minutes,
                   COALESCE(bool_and(h.overnight_hourly_cents IS NOT NULL), true) AS all_tell, count(*) AS additions
            FROM contract_added_hours h
            WHERE h.contract_id = c.id AND h.state = 'agreed' AND h.minutes IS NOT NULL
        ) a
        WHERE e.id = target_engagement_id
          AND c.status = 'signed'
          AND (c.postpartum_minutes IS NOT NULL OR a.additions > 0)
          AND (
              e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
              OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
          )
    ) b
$$;
-- +goose StatementEnd

-- When the first hours were added to a Contract that held none: an earlier
-- Visit came with the Contract's one price and used none of them. NULL is
-- "every Visit counts".
-- +goose StatementBegin
CREATE FUNCTION engagement_hours_count_since(target_engagement_id uuid)
RETURNS timestamptz
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT min(h.added_at)
    FROM engagements e
    JOIN contracts c ON c.engagement_id = e.id
    JOIN contract_added_hours h ON h.contract_id = c.id
    WHERE e.id = target_engagement_id
      AND c.status = 'signed' AND c.postpartum_minutes IS NULL
      AND h.state = 'agreed' AND h.minutes IS NOT NULL
      AND (
          e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
          OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
      )
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION engagement_hours_count_since(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION engagement_hours_count_since(uuid) TO app_runtime;

-- One birth is one Engagement and one Credit. The asker says when the care
-- is for another birth than the one the Client already has care for.
ALTER TABLE engagement_requests ADD COLUMN different_birth boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE engagement_requests DROP COLUMN different_birth;
DROP FUNCTION engagement_hours_count_since(uuid);
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagement_hours_bought(target_engagement_id uuid)
RETURNS TABLE (minutes bigint, overnight_minutes bigint, tells_overnight boolean, included boolean)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT c.postpartum_minutes + a.minutes, COALESCE(c.overnight_minutes, 0) + a.overnight_minutes,
           c.overnight_hourly_cents IS NOT NULL, c.hourly_cents IS NULL
    FROM engagements e
    JOIN contracts c ON c.engagement_id = e.id
    CROSS JOIN LATERAL (
        SELECT COALESCE(sum(h.minutes), 0)::bigint AS minutes, COALESCE(sum(h.overnight_minutes), 0)::bigint AS overnight_minutes
        FROM contract_added_hours h
        WHERE h.contract_id = c.id AND h.state = 'agreed'
    ) a
    WHERE e.id = target_engagement_id
      AND c.status = 'signed'
      AND c.postpartum_minutes IS NOT NULL
      AND (
          e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
          OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
      )
$$;
-- +goose StatementEnd
ALTER TABLE contracts DROP CONSTRAINT contracts_amount_agrees_with_hours;
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    CASE WHEN hourly_cents IS NULL THEN added_cents = 0
    ELSE added_cents >= 0
         AND abs((amount_cents - added_cents) * 60
                 - postpartum_minutes * hourly_cents
                 - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60
    END
);
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION contract_added_hours_fit_contract() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM contracts c JOIN engagements e ON e.id = c.engagement_id
         WHERE c.id = NEW.contract_id AND c.status = 'signed'
           AND e.id = NEW.engagement_id AND e.practice_id = NEW.practice_id
           AND c.hourly_cents = NEW.hourly_cents
           AND c.overnight_hourly_cents IS NOT DISTINCT FROM NEW.overnight_hourly_cents
           AND c.amount_cents = NEW.contract_amount_before_cents
    ) THEN
        RAISE EXCEPTION 'hours are added to a signed Contract sold by the hour, at its own rates and price';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd
ALTER TABLE contract_added_hours DROP CONSTRAINT contract_added_hours_shape;
ALTER TABLE contract_added_hours
    DROP COLUMN description,
    ALTER COLUMN minutes SET NOT NULL,
    ALTER COLUMN hourly_cents SET NOT NULL;
ALTER TABLE contract_added_hours ADD CONSTRAINT contract_added_hours_shape CHECK (
    (overnight_minutes IS NULL) = (overnight_hourly_cents IS NULL)
    AND minutes + COALESCE(overnight_minutes, 0) > 0
);
