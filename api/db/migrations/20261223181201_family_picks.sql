-- +goose Up
-- #4289 (ADR-0008, amended 2026-12-23): the Doula the family picks.
--
-- A family_picks row is one set of Offers whose work goes to the Doula the
-- family picks. An Offer in no set goes to the first Doula to say yes.
CREATE TABLE family_picks (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    engagement_id     uuid NOT NULL REFERENCES engagements (id),
    family_decides_by date NOT NULL,
    -- The end of that day in the Practice's timezone (ADR-0036).
    runs_out_at       timestamptz NOT NULL,
    opened_at         timestamptz NOT NULL,
    opened_by         uuid NOT NULL REFERENCES staff (id),
    picked_offer_id   uuid,
    picked_at         timestamptz,

    CONSTRAINT family_picks_ends_after_it_opens CHECK (runs_out_at > opened_at),
    CONSTRAINT family_picks_picked_shape CHECK ((picked_offer_id IS NULL) = (picked_at IS NULL)),
    CONSTRAINT family_picks_engagement_key UNIQUE (id, engagement_id)
);

CREATE INDEX family_picks_by_engagement ON family_picks (engagement_id, opened_at DESC);

ALTER TABLE engagement_offers
    ADD COLUMN family_pick_id uuid,
    ADD COLUMN available_at timestamptz,
    ADD COLUMN family_met_on date,
    ADD COLUMN shown_at timestamptz,
    ADD COLUMN shown_by uuid REFERENCES staff (id);

ALTER TABLE engagement_offers
    ADD CONSTRAINT engagement_offers_family_pick
    FOREIGN KEY (family_pick_id, engagement_id) REFERENCES family_picks (id, engagement_id);

ALTER TABLE engagement_offers
    ADD CONSTRAINT engagement_offers_family_pick_key UNIQUE (id, family_pick_id);

ALTER TABLE family_picks
    ADD CONSTRAINT family_picks_picked_offer
    FOREIGN KEY (picked_offer_id, id) REFERENCES engagement_offers (id, family_pick_id);

CREATE INDEX engagement_offers_by_family_pick ON engagement_offers (family_pick_id) WHERE family_pick_id IS NOT NULL;

DROP INDEX engagement_offers_one_open_per_staff;
CREATE UNIQUE INDEX engagement_offers_one_open_per_staff
    ON engagement_offers (engagement_id, staff_id)
    WHERE state IN ('offered', 'available') AND staff_id IS NOT NULL;

DROP INDEX engagement_offers_one_open_per_invitation;
CREATE UNIQUE INDEX engagement_offers_one_open_per_invitation
    ON engagement_offers (engagement_id, invitation_id)
    WHERE state IN ('offered', 'available') AND invitation_id IS NOT NULL;

CREATE OR REPLACE FUNCTION offer_state_at(p_state offer_state, p_expires_at timestamptz, p_at timestamptz)
RETURNS offer_state
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN CASE
    WHEN p_state IN ('offered', 'available') AND p_expires_at <= p_at THEN 'expired'::offer_state
    ELSE p_state
END;

-- offer_open_at is an Offer still to be answered. offer_live_at is one that
-- still stands: to be answered, or answered with a yes and nobody booked.
CREATE FUNCTION offer_live_at(p_state offer_state, p_expires_at timestamptz, p_at timestamptz)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN offer_state_at(p_state, p_expires_at, p_at) IN ('offered', 'available');

ALTER TABLE engagement_offers DROP CONSTRAINT engagement_offers_lifecycle;
ALTER TABLE engagement_offers ADD CONSTRAINT engagement_offers_lifecycle CHECK (
    (family_pick_id IS NOT NULL OR (available_at IS NULL AND family_met_on IS NULL AND shown_at IS NULL))
    AND (shown_at IS NULL) = (shown_by IS NULL)
    AND (
        (state = 'offered'
            AND available_at IS NULL
            AND decided_at IS NULL AND decided_by IS NULL AND decided_by_kind IS NULL)
     OR (state = 'available'
            AND available_at IS NOT NULL AND available_at < expires_at AND staff_id IS NOT NULL
            AND decided_at IS NULL AND decided_by IS NULL AND decided_by_kind IS NULL)
     OR (state = 'expired'
            AND decided_by_kind IS NOT DISTINCT FROM 'lapse'
            AND decided_by IS NULL
            AND decided_at IS NOT DISTINCT FROM expires_at)
     OR (state IN ('accepted', 'declined', 'withdrawn', 'superseded')
            AND (state <> 'accepted' OR (family_pick_id IS NULL) = (available_at IS NULL))
            AND decided_at IS NOT NULL AND decided_at < expires_at
            AND ((decided_by_kind IS NOT DISTINCT FROM 'staff' AND decided_by IS NOT NULL)
              OR (decided_by_kind IS NOT DISTINCT FROM 'invitee' AND state = 'declined' AND decided_by IS NULL)
              OR (decided_by_kind IS NOT DISTINCT FROM 'completion' AND state = 'withdrawn' AND decided_by IS NULL)))
    )
) NOT VALID;

GRANT SELECT, INSERT, UPDATE ON family_picks TO app_runtime;
ALTER TABLE family_picks ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY family_picks_practice_visibility ON family_picks
    USING (
        EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = family_picks.engagement_id
               AND e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        )
    );

CREATE POLICY family_picks_token_lookup ON family_picks
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM engagement_offers o
              JOIN practice_invitations pi ON pi.id = o.invitation_id
             WHERE o.family_pick_id = family_picks.id
               AND pi.token_digest = NULLIF(current_setting('app.invite_token_digest', true), '')
        )
    );

CREATE POLICY family_picks_notification_worker ON family_picks
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

-- ADR-0083: the person a Client shares care with neither reads nor makes the
-- pick. No policy opens either table to a Client's session: the portal reads
-- a name and a picture through the Practice's scope, and an Offer's row also
-- holds the fee.
CREATE POLICY family_picks_no_support_person ON family_picks AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY engagement_offers_no_support_person ON engagement_offers AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
-- +goose StatementEnd

-- The mail to somebody who never joined the Practice, when another Doula is
-- booked. It carries no link and no code.
ALTER TABLE engagement_offer_outbox ADD COLUMN is_closed_notice boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------
-- doula_pick_notice_outbox: a Practice Notification (ADR-0009) to the Client
-- that there is a Doula to pick, one for each set of Offers. Content-free.
-- ---------------------------------------------------------------------
CREATE TYPE doula_pick_notice_outbox_status AS ENUM ('pending', 'sent', 'skipped', 'dead_lettered');

CREATE TABLE doula_pick_notice_outbox (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id           uuid NOT NULL REFERENCES practices (id),
    family_pick_id        uuid NOT NULL REFERENCES family_picks (id),
    triggered_by_staff_id uuid NOT NULL REFERENCES staff (id),
    status                doula_pick_notice_outbox_status NOT NULL DEFAULT 'pending',
    attempt_count         int NOT NULL DEFAULT 0,
    next_attempt_at       timestamptz NOT NULL,
    created_at            timestamptz NOT NULL,
    sent_at               timestamptz,
    last_error            text,
    sent_to_address       text,
    skip_reason           outbox_skip_reason,
    skipped_at            timestamptz,
    dead_letter_reason    outbox_dead_letter_reason,
    dead_lettered_at      timestamptz,
    CONSTRAINT doula_pick_notice_outbox_status_shape CHECK (
        (sent_at IS NOT NULL) = (status = 'sent')
        AND (skip_reason IS NOT NULL) = (status::text = 'skipped')
        AND (skipped_at IS NOT NULL) = (status::text = 'skipped')
    ),
    CONSTRAINT doula_pick_notice_outbox_dead_letter_reason_check
        CHECK ((status = 'dead_lettered') = (dead_letter_reason IS NOT NULL))
);

CREATE UNIQUE INDEX doula_pick_notice_outbox_one_per_set
    ON doula_pick_notice_outbox (family_pick_id)
    WHERE status IN ('pending', 'sent');

CREATE INDEX doula_pick_notice_outbox_claim
    ON doula_pick_notice_outbox (next_attempt_at)
    WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE ON doula_pick_notice_outbox TO app_runtime;

-- No RLS on the outbox itself, platform-level like every other outbox table.

-- ops_outbox_status (00271), restated in full with an arm for the new table.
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
        SELECT 'doula_pick_notice_outbox'::text AS outbox,
               count(*) FILTER (WHERE status = 'pending') AS pending,
               count(*) FILTER (WHERE status = 'sent') AS sent,
               count(*) FILTER (WHERE status::text = 'skipped') AS skipped,
               count(*) FILTER (WHERE status = 'dead_lettered') AS dead_lettered,
               0 AS bounced,
               0 AS complained,
               min(next_attempt_at) FILTER (WHERE status = 'pending' AND next_attempt_at <= p_now) AS oldest_due_at
          FROM doula_pick_notice_outbox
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
    RAISE EXCEPTION '20261223181201 is not reversible: restate ops_outbox_status from 00271 by hand';
END
$$;
-- +goose StatementEnd
