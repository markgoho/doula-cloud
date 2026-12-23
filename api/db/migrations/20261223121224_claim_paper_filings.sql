-- +goose Up
-- #4040: a late Claim a Practice mailed to its payer itself, for a delay reason
-- the payer takes only on paper. DoulaCloud sent nothing, so it is not a row of
-- claim_submissions, which the outbox, the clearinghouse cost and the
-- covered-entity rule read. A row is never changed.
CREATE TABLE claim_paper_filings (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    claim_id       uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id     uuid NOT NULL UNIQUE REFERENCES claim_versions (id) ON DELETE CASCADE,
    delay_reason   text NOT NULL CHECK (btrim(delay_reason) <> ''),
    delay_ended_on date NOT NULL,
    mailed_on      date NOT NULL CHECK (mailed_on >= delay_ended_on),
    recorded_by    uuid NOT NULL REFERENCES staff (id),
    recorded_at    timestamptz NOT NULL
);

CREATE INDEX claim_paper_filings_by_claim ON claim_paper_filings (claim_id);

GRANT SELECT, INSERT ON claim_paper_filings TO app_runtime;

ALTER TABLE claim_paper_filings ENABLE ROW LEVEL SECURITY;

CREATE POLICY claim_paper_filings_practice_visibility ON claim_paper_filings
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- A payer's answer has no session: it finds the version by its patient control
-- number, as claim_versions_webhook_door lets it.
CREATE POLICY claim_paper_filings_webhook_door ON claim_paper_filings FOR SELECT
    USING (current_setting('app.clearinghouse_webhook_trusted', true) = 'true');

-- +goose Down
DROP TABLE claim_paper_filings;
