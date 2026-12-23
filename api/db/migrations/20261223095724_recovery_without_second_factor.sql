-- +goose Up
-- #4180: a recovery code spent when the account held no second factor. The
-- sessions ended and the code was used, and nothing was removed.
ALTER TYPE staff_auth_event_reason ADD VALUE 'recovery_without_second_factor';

-- Names only 'support', because Postgres refuses the new value in the
-- transaction that adds it. NOT VALID, as in 00150, whose constraint this
-- replaces.
ALTER TABLE staff_auth_events DROP CONSTRAINT staff_auth_events_actor_shape;
ALTER TABLE staff_auth_events ADD CONSTRAINT staff_auth_events_actor_shape CHECK (
    (reason <> 'support' AND actor_staff_id IS NOT NULL AND actor_operator_act_id IS NULL)
    OR (reason = 'support' AND actor_operator_act_id IS NOT NULL AND actor_staff_id IS NULL)
) NOT VALID;

-- +goose Down
DELETE FROM staff_auth_events WHERE reason = 'recovery_without_second_factor';
ALTER TABLE staff_auth_events DROP CONSTRAINT staff_auth_events_actor_shape;
ALTER TYPE staff_auth_event_reason RENAME TO staff_auth_event_reason_old;
CREATE TYPE staff_auth_event_reason AS ENUM
    ('owner_vouched', 'self_service', 'support', 'enrolled', 'removed', 'login_deleted');
ALTER TABLE staff_auth_events
    ALTER COLUMN reason TYPE staff_auth_event_reason
    USING reason::text::staff_auth_event_reason;
DROP TYPE staff_auth_event_reason_old;
ALTER TABLE staff_auth_events ADD CONSTRAINT staff_auth_events_actor_shape CHECK (
    (reason IN ('owner_vouched', 'self_service', 'enrolled', 'removed', 'login_deleted')
        AND actor_staff_id IS NOT NULL AND actor_operator_act_id IS NULL)
    OR (reason = 'support' AND actor_operator_act_id IS NOT NULL AND actor_staff_id IS NULL)
) NOT VALID;
