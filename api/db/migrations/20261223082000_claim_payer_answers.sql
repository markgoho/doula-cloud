-- +goose Up
-- #3929: what a payer said by phone about a Claim it paid $0.00 on, where no
-- status answer says whether it denied the Claim or paid it at zero. It has a
-- table of its own, apart from claim_status_checks, because the payer never
-- sent it: a Staff member typed it. A row is never changed. The newest one
-- since the version's last remittance settles the version until the payer sends
-- an F1 or F2 status answer or another remittance.
CREATE TABLE claim_payer_answers (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id    uuid NOT NULL REFERENCES practices (id),
    claim_id       uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id     uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    answer         text NOT NULL CHECK (answer IN ('denied', 'paid_at_zero')),
    spoke_to       text NOT NULL CHECK (btrim(spoke_to) <> ''),
    call_reference text,
    answered_on    date NOT NULL,
    recorded_by    uuid NOT NULL REFERENCES staff (id),
    recorded_at    timestamptz NOT NULL
);

CREATE INDEX claim_payer_answers_by_version ON claim_payer_answers (version_id, recorded_at DESC);
CREATE INDEX claim_payer_answers_by_claim ON claim_payer_answers (claim_id);

GRANT SELECT, INSERT ON claim_payer_answers TO app_runtime;

ALTER TABLE claim_payer_answers ENABLE ROW LEVEL SECURITY;

CREATE POLICY claim_payer_answers_practice_visibility ON claim_payer_answers
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE claim_payer_answers;
