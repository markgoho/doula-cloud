-- +goose Up
-- #3474 (spec #3461, #3383): the send of a Claim. One row per attempt to file a
-- frozen Claim version with the clearinghouse, written in the same transaction
-- that freezes the version, drained by a worker on the outbox's backoff. The
-- version's patient control number is the clearinghouse's Idempotency-Key, so
-- a retry never files twice.
--
-- The row is the audit trail of the send: who asked (requested_by), when
-- (created_at), what the clearinghouse answered (outcome, its references,
-- problems) and when (answered_at). outcome is null until the clearinghouse
-- answers. 'not_sent' is the clearinghouse's own edits refusing the Claim
-- before any payer saw it: the outbox row is done (status sent, because the
-- clearinghouse answered) and problems say why. A transport failure that
-- outlasts the backoff dead-letters the row and the Claim offers Send again.
--
-- The eligibility override is the Staff member saying coverage was confirmed
-- another way after a check outage: who, when, and the dates of service it
-- covers, on the row it let through.
--
-- No Client data lives here: the worker reads the frozen version and the
-- Payer period under the Practice's own scope at drain time. Like every
-- outbox the table is platform-level; problems hold the clearinghouse's words
-- about the Claim and are only ever read through the Claim.
CREATE TYPE claim_submissions_status AS ENUM ('pending', 'sent', 'skipped', 'dead_lettered');

CREATE TABLE claim_submissions (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id                 uuid NOT NULL REFERENCES practices (id),
    claim_id                    uuid NOT NULL REFERENCES claims (id) ON DELETE CASCADE,
    version_id                  uuid NOT NULL REFERENCES claim_versions (id) ON DELETE CASCADE,
    requested_by                uuid REFERENCES staff (id),
    status                      claim_submissions_status NOT NULL DEFAULT 'pending',
    attempt_count               int NOT NULL DEFAULT 0,
    next_attempt_at             timestamptz NOT NULL DEFAULT now(),
    created_at                  timestamptz NOT NULL,
    sent_at                     timestamptz,
    last_error                  text,
    skip_reason                 outbox_skip_reason,
    skipped_at                  timestamptz,
    dead_letter_reason          outbox_dead_letter_reason,
    outcome                     text CHECK (outcome IN ('accepted', 'not_sent')),
    clearinghouse_claim_id      text,
    clearinghouse_submission_id text,
    problems                    jsonb NOT NULL DEFAULT '[]',
    answered_at                 timestamptz,
    override_by                 uuid REFERENCES staff (id),
    override_at                 timestamptz,
    override_dates              date[],
    CONSTRAINT claim_submissions_status_shape CHECK (
        (sent_at IS NOT NULL) = (status = 'sent')
        AND (skip_reason IS NOT NULL) = (status::text = 'skipped')
        AND (skipped_at IS NOT NULL) = (status::text = 'skipped')
    ),
    CONSTRAINT claim_submissions_dead_letter_reason_check
        CHECK ((status = 'dead_lettered') = (dead_letter_reason IS NOT NULL)),
    CONSTRAINT claim_submissions_answer_shape CHECK ((outcome IS NULL) = (answered_at IS NULL)),
    CONSTRAINT claim_submissions_override_shape CHECK (
        (override_by IS NULL) = (override_at IS NULL) AND (override_by IS NULL) = (override_dates IS NULL)
    )
);

-- A version is in flight or filed at most once. A dead-lettered attempt does
-- not count, so Send again can queue a second row for the same version.
CREATE UNIQUE INDEX claim_submissions_one_live
    ON claim_submissions (version_id)
    WHERE status IN ('pending', 'sent');

CREATE INDEX claim_submissions_claim
    ON claim_submissions (version_id, created_at DESC);

CREATE INDEX claim_submissions_claim_due
    ON claim_submissions (next_attempt_at)
    WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE ON claim_submissions TO app_runtime;

-- +goose Down
DROP TABLE claim_submissions;
DROP TYPE claim_submissions_status;
