-- +goose Up
-- #4283: what a person said a Visit was, where the overnight rule got it
-- wrong. NULL is "nobody said", and carehours.KindOf answers.
ALTER TABLE visits ADD COLUMN recorded_overnight boolean;

-- The hours a signed Contract holds, with no rate and no price. A Support
-- Person reads no Contract, and does read how many hours are left.
-- +goose StatementBegin
CREATE FUNCTION engagement_hours_bought(target_engagement_id uuid)
RETURNS TABLE (minutes bigint, overnight_minutes bigint, tells_overnight boolean, included boolean)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT c.postpartum_minutes, COALESCE(c.overnight_minutes, 0),
           c.overnight_hourly_cents IS NOT NULL, c.hourly_cents IS NULL
    FROM engagements e
    JOIN contracts c ON c.engagement_id = e.id
    WHERE e.id = target_engagement_id
      AND c.status = 'signed'
      AND c.postpartum_minutes IS NOT NULL
      AND (
          e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
          OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
      )
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION engagement_hours_bought(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION engagement_hours_bought(uuid) TO app_runtime;

-- +goose Down
DROP FUNCTION engagement_hours_bought(uuid);
ALTER TABLE visits DROP COLUMN recorded_overnight;
