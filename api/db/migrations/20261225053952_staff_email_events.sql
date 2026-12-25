-- +goose Up
-- #1650: each change a person makes to their own account email address: who
-- made it, when, and the address before and after. A login deletion takes both
-- addresses off and keeps the rest (ADR-0033).
CREATE TABLE staff_email_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id       uuid NOT NULL REFERENCES staff (id),
    previous_email text,
    email          text,
    actor_staff_id uuid NOT NULL REFERENCES staff (id),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX staff_email_events_staff ON staff_email_events (staff_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE (previous_email, email) ON staff_email_events TO app_runtime;
ALTER TABLE staff_email_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_email_events_self ON staff_email_events
    USING (
        NULLIF(current_setting('app.current_practice_id', true), '') IS NULL
        AND staff_id = current_staff_id()
    )
    WITH CHECK (
        NULLIF(current_setting('app.current_practice_id', true), '') IS NULL
        AND staff_id = current_staff_id()
        AND actor_staff_id = current_staff_id()
    );

-- +goose Down
DROP TABLE staff_email_events;
