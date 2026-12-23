-- +goose Up
-- #4233: what a person recorded about asking a payer to review a Claim denied
-- as past its final window: that the review was asked for, with the day and how
-- the request went, and what the payer's letter answered. The payer sends
-- neither to DoulaCloud. A row is never changed: the newest one stands and the
-- ones before it stay as the record.
CREATE TABLE claim_review_steps (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    claim_id    uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id  uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    step        text NOT NULL CHECK (step IN ('asked', 'allowed', 'not_allowed')),
    happened_on date NOT NULL,
    sent_by     text CHECK (sent_by IN ('fax', 'email', 'mail')),
    recorded_by uuid NOT NULL REFERENCES staff (id),
    recorded_at timestamptz NOT NULL,
    CHECK ((step = 'asked') = (sent_by IS NOT NULL))
);

CREATE INDEX claim_review_steps_by_claim ON claim_review_steps (claim_id, recorded_at DESC);

GRANT SELECT, INSERT ON claim_review_steps TO app_runtime;

ALTER TABLE claim_review_steps ENABLE ROW LEVEL SECURITY;

CREATE POLICY claim_review_steps_practice_visibility ON claim_review_steps
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE claim_review_steps;
