-- +goose Up
-- #3935: when a Visit is meant to end, beside when it is meant to start. NULL
-- is "no end given". It is the plan, never what happened: started_at and
-- duration_minutes (00220) hold that. 25 hours is one day in the Practice's
-- zone on the day the clocks go back; the handler holds the exact rule.
ALTER TABLE visits
    ADD COLUMN scheduled_end_at timestamptz,
    ADD CONSTRAINT visits_scheduled_end_after_start CHECK (
        scheduled_end_at IS NULL
        OR (scheduled_at IS NOT NULL
            AND scheduled_end_at > scheduled_at
            AND scheduled_end_at - scheduled_at <= interval '25 hours')
    );

-- +goose Down
ALTER TABLE visits DROP CONSTRAINT visits_scheduled_end_after_start, DROP COLUMN scheduled_end_at;
