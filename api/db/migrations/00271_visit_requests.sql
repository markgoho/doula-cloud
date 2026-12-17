-- +goose Up
-- A Visit Request (#3685, ADR-0079): a Client asking, from the portal, for a
-- Visit on one Engagement -- days, optional times of day, an optional note.
-- It is a request and never booking: nothing here holds a Doula's free time.
--
-- Three things land together:
--
--   * visit_requests, the request itself, one waiting row per Engagement;
--   * staff_notice_kind 'visit_requested', the Platform Notification to the
--     Doulas on the Engagement (or the Owners and Admins where none is on it);
--   * visit_request_notice_outbox, the Practice Notification to the Client
--     that a Visit was added for her, content-free.
--
-- Rows are never deleted by app_runtime. A Client's note is nulled in place
-- by Erasure (client/erase.go); a merge moves the Engagement and so the
-- request with it.
-- ---------------------------------------------------------------------

CREATE TYPE visit_request_state AS ENUM ('waiting', 'added', 'closed', 'canceled');

CREATE TABLE visit_requests (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id         uuid NOT NULL REFERENCES practices (id),
    engagement_id       uuid NOT NULL REFERENCES engagements (id),
    state               visit_request_state NOT NULL DEFAULT 'waiting',
    -- Calendar days in the Practice's own timezone (ADR-0036), sorted and
    -- without repeats; the BFF checks them against the Practice's today.
    days                date[] NOT NULL,
    times_of_day        text[] NOT NULL DEFAULT '{}',
    note                text,
    requested_at        timestamptz NOT NULL,
    changed_at          timestamptz,
    -- When it stopped waiting, whichever way, and who ended it when a Staff
    -- member did. A Client canceling it ends it with no Staff member.
    ended_at            timestamptz,
    ended_by_staff_id   uuid REFERENCES staff (id),
    visit_id            uuid REFERENCES visits (id),
    closing_message_id  uuid REFERENCES messages (id),

    CONSTRAINT visit_requests_days_count
        CHECK (cardinality(days) BETWEEN 1 AND 14),
    CONSTRAINT visit_requests_times_of_day_allowed
        CHECK (times_of_day <@ ARRAY['morning', 'afternoon', 'evening']::text[] AND cardinality(times_of_day) <= 3),
    CONSTRAINT visit_requests_note_length
        CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),

    -- What each state holds.
    --   waiting   nothing decided.
    --   added     a Staff member added the Visit that answers it.
    --   closed    a Staff member closed it: a reply, or care completed.
    --   canceled  the Client withdrew it.
    CONSTRAINT visit_requests_state_shape CHECK (
        (state = 'waiting'
            AND ended_at IS NULL AND ended_by_staff_id IS NULL AND visit_id IS NULL AND closing_message_id IS NULL)
        OR (state = 'added'
            AND ended_at IS NOT NULL AND ended_by_staff_id IS NOT NULL AND visit_id IS NOT NULL AND closing_message_id IS NULL)
        OR (state = 'closed'
            AND ended_at IS NOT NULL AND ended_by_staff_id IS NOT NULL AND visit_id IS NULL)
        OR (state = 'canceled'
            AND ended_at IS NOT NULL AND ended_by_staff_id IS NULL AND visit_id IS NULL AND closing_message_id IS NULL)
    )
);

COMMENT ON TABLE visit_requests IS
    'A Client''s request for a Visit on one Engagement (ADR-0079). One waiting row per Engagement. Rows are never deleted by app_runtime; Erasure nulls the note in place.';

CREATE UNIQUE INDEX visit_requests_one_waiting
    ON visit_requests (engagement_id)
    WHERE state = 'waiting';

CREATE INDEX visit_requests_waiting_by_practice
    ON visit_requests (practice_id, requested_at, id)
    WHERE state = 'waiting';

CREATE INDEX visit_requests_by_engagement
    ON visit_requests (engagement_id, requested_at DESC);

GRANT SELECT, INSERT, UPDATE ON visit_requests TO app_runtime;

ALTER TABLE visit_requests ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY visit_requests_practice_visibility ON visit_requests
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The Client's own tier: a request on an Engagement she owns, and no other.
-- An ALL policy, since she asks, changes and cancels. The row's practice_id
-- must be her Engagement's, so a write cannot name another Practice.
CREATE POLICY visit_requests_client_visibility ON visit_requests
    USING (
        EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = visit_requests.engagement_id
               AND e.practice_id = visit_requests.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

-- The notification workers recheck a request before they mail anyone, with
-- no Practice set, the way 00187 does for consultation_requests.
CREATE POLICY visit_requests_notification_worker ON visit_requests
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- The Platform Notification to Staff, on 00138's outbox. subject_id is the
-- visit_requests row.
ALTER TYPE staff_notice_kind ADD VALUE 'visit_requested';

-- ---------------------------------------------------------------------
-- visit_request_notice_outbox: a Practice Notification (ADR-0009) to the
-- Client that a Visit was added for her, queued in the transaction that
-- adds it. Content-free: it names no Client, no Practice and no date, and
-- carries one link. Shaped like invoice_notice_outbox (00209) and born on
-- the lifecycle 00152 and 00169 gave every outbox. A Client with no way
-- into the portal is dead-lettered at send time.
-- ---------------------------------------------------------------------

CREATE TYPE visit_request_notice_outbox_status AS ENUM ('pending', 'sent', 'skipped', 'dead_lettered');

CREATE TABLE visit_request_notice_outbox (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id           uuid NOT NULL REFERENCES practices (id),
    request_id            uuid NOT NULL REFERENCES visit_requests (id),
    triggered_by_staff_id uuid REFERENCES staff (id),
    status                visit_request_notice_outbox_status NOT NULL DEFAULT 'pending',
    attempt_count         int NOT NULL DEFAULT 0,
    next_attempt_at       timestamptz NOT NULL,
    created_at            timestamptz NOT NULL,
    sent_at               timestamptz,
    last_error            text,
    sent_to_address       text,
    skip_reason           outbox_skip_reason,
    skipped_at            timestamptz,
    dead_letter_reason    outbox_dead_letter_reason,
    CONSTRAINT visit_request_notice_outbox_status_shape CHECK (
        (sent_at IS NOT NULL) = (status = 'sent')
        AND (skip_reason IS NOT NULL) = (status::text = 'skipped')
        AND (skipped_at IS NOT NULL) = (status::text = 'skipped')
    ),
    CONSTRAINT visit_request_notice_outbox_dead_letter_reason_check
        CHECK ((status = 'dead_lettered') = (dead_letter_reason IS NOT NULL))
);

CREATE UNIQUE INDEX visit_request_notice_outbox_one_pending
    ON visit_request_notice_outbox (request_id)
    WHERE status = 'pending';

CREATE INDEX visit_request_notice_outbox_claim
    ON visit_request_notice_outbox (next_attempt_at)
    WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE ON visit_request_notice_outbox TO app_runtime;

-- No RLS on the outbox itself, platform-level like every other outbox table.


-- ops_outbox_status (00261), restated in full with an arm for the new table.
DROP FUNCTION ops_outbox_status(timestamptz);

-- +goose StatementBegin
CREATE FUNCTION ops_outbox_status(p_now timestamptz)
RETURNS TABLE (outbox text, pending integer, sent integer, skipped integer, dead_lettered integer,
               bounced integer, complained integer, oldest_due_at timestamptz)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT s.outbox, s.pending::integer, s.sent::integer, s.skipped::integer, s.dead_lettered::integer,
           s.bounced::integer, s.complained::integer, s.oldest_due_at FROM (
        SELECT 'consultation_request_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM consultation_request_outbox
        UNION ALL
        SELECT 'visit_request_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM visit_request_notice_outbox
        UNION ALL
        SELECT 'superbill_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM superbill_notice_outbox
        UNION ALL
        SELECT 'contract_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM contract_notice_outbox
        UNION ALL
        SELECT 'connect_nudge_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM connect_nudge_outbox
        UNION ALL
        SELECT 'coverage_gap_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM coverage_gap_outbox
        UNION ALL
        SELECT 'engagement_offer_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM engagement_offer_outbox
        UNION ALL
        SELECT 'engagement_request_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM engagement_request_outbox
        UNION ALL
        SELECT 'feedback_issue_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM feedback_issue_outbox
        UNION ALL
        SELECT 'legal_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM legal_notice_outbox
        UNION ALL
        SELECT 'invoice_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM invoice_notice_outbox
        UNION ALL
        SELECT 'low_credit_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM low_credit_outbox
        UNION ALL
        SELECT 'payment_received_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM payment_received_outbox
        UNION ALL
        SELECT 'payout_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM payout_outbox
        UNION ALL
        SELECT 'portal_address_change_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_address_change_outbox
        UNION ALL
        SELECT 'portal_invite_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               count(*) FILTER (WHERE status = 'bounced') AS bounced,
               count(*) FILTER (WHERE status = 'complained') AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_invite_outbox
        UNION ALL
        SELECT 'portal_magic_link_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM portal_magic_link_outbox
        UNION ALL
        SELECT 'practice_deletion_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM practice_deletion_outbox
        UNION ALL
        SELECT 'session_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM session_notice_outbox
        UNION ALL
        SELECT 'site_build_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'dispatched') AS sent,
               0 AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(created_at) FILTER (WHERE status = 'pending' AND created_at <= p_now) AS oldest_due_at
          FROM site_build_outbox
        UNION ALL
        SELECT 'staff_email_change_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_email_change_outbox
        UNION ALL
        SELECT 'staff_invite_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_invite_outbox
        UNION ALL
        SELECT 'staff_mfa_recovery_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_mfa_recovery_outbox
        UNION ALL
        SELECT 'staff_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_notice_outbox
        UNION ALL
        SELECT 'staff_token_mail_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM staff_token_mail_outbox
        UNION ALL
        SELECT 'welcome_credits_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM welcome_credits_outbox
        UNION ALL
        SELECT 'claim_submissions'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM claim_submissions
    ) s
     ORDER BY s.outbox
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_outbox_status(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_outbox_status(timestamptz) TO ops_runtime;

-- +goose Down
-- Not reversible by script: ops_outbox_status is restated whole, and
-- pre-launch there is nothing to roll back to.
-- +goose StatementBegin
DO $$
BEGIN
    RAISE EXCEPTION '00271 is not reversible: restate ops_outbox_status from 00261 by hand';
END
$$;
-- +goose StatementEnd
