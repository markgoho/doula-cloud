-- +goose Up
-- #4038: the Practice export runs as the Owner, and the only policy on
-- notification_preferences admitted the Client, so the file was always empty.
-- +goose StatementBegin
CREATE POLICY notification_preferences_owner_read ON notification_preferences
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM engagements e
            JOIN practice_memberships pm ON pm.practice_id = e.practice_id
            WHERE e.id = notification_preferences.engagement_id
              AND e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.roles && ARRAY['owner']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP POLICY notification_preferences_owner_read ON notification_preferences;
