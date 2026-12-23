-- +goose Up
-- ADR-0083 (#3941, #4243): a Client gives one other person their own way
-- into the portal, for one Engagement.
--
-- A table of its own, never client_portal_users: every policy, join and
-- function in this schema reads a client_portal_users row as "the Client",
-- so a second person's row there would open everything at once.
--
-- app.current_support_person_id is set beside app.current_client_id for a
-- Support Person's request, and only by the door clientauth opens to one.
CREATE TYPE support_person_state AS ENUM ('invited', 'accepted', 'removed');
CREATE TYPE support_person_removed_by AS ENUM ('client', 'erasure', 'merge');

CREATE TABLE support_people (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id             uuid NOT NULL REFERENCES practices (id),
    engagement_id           uuid NOT NULL REFERENCES engagements (id),
    state                   support_person_state NOT NULL DEFAULT 'invited',
    name                    text NOT NULL,
    email                   text,
    sees_messages           boolean NOT NULL,
    identity_uid            text REFERENCES portal_accounts (identifier),
    invite_token            uuid,
    invite_token_expires_at timestamptz,
    invited_at              timestamptz NOT NULL,
    accepted_at             timestamptz,
    removed_at              timestamptz,
    removed_by              support_person_removed_by,

    CONSTRAINT support_people_name_length CHECK (char_length(name) BETWEEN 1 AND 100),
    CONSTRAINT support_people_state_shape CHECK (
        (state = 'invited' AND email IS NOT NULL AND identity_uid IS NULL
            AND invite_token IS NOT NULL AND invite_token_expires_at IS NOT NULL
            AND accepted_at IS NULL AND removed_at IS NULL AND removed_by IS NULL)
        OR (state = 'accepted' AND email IS NOT NULL AND identity_uid IS NOT NULL
            AND invite_token IS NULL AND invite_token_expires_at IS NULL
            AND accepted_at IS NOT NULL AND removed_at IS NULL AND removed_by IS NULL)
        OR (state = 'removed' AND email IS NULL AND identity_uid IS NULL
            AND invite_token IS NULL AND invite_token_expires_at IS NULL
            AND removed_at IS NOT NULL AND removed_by IS NOT NULL)
    )
);

CREATE UNIQUE INDEX support_people_one_open ON support_people (engagement_id) WHERE state <> 'removed';
CREATE UNIQUE INDEX support_people_invite_token ON support_people (invite_token) WHERE invite_token IS NOT NULL;
CREATE INDEX support_people_identity_uid ON support_people (identity_uid) WHERE identity_uid IS NOT NULL;
CREATE INDEX support_people_engagement ON support_people (engagement_id);

GRANT SELECT, INSERT, UPDATE ON support_people TO app_runtime;
ALTER TABLE support_people ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY support_people_client ON support_people
    USING (
        NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL
        AND EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = support_people.engagement_id
               AND e.practice_id = support_people.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY support_people_self ON support_people
    FOR SELECT
    USING (NULLIF(current_setting('app.current_practice_id', true), '') IS NULL AND identity_uid = NULLIF(current_setting('app.current_identity_uid', true), ''));

CREATE POLICY support_people_invite_select ON support_people
    FOR SELECT
    USING (state = 'invited' AND invite_token = NULLIF(current_setting('app.invite_token', true), '')::uuid);

CREATE POLICY support_people_invite_accept ON support_people
    FOR UPDATE
    USING (state = 'invited' AND invite_token = NULLIF(current_setting('app.invite_token', true), '')::uuid)
    WITH CHECK (state = 'accepted' AND identity_uid = NULLIF(current_setting('app.current_identity_uid', true), ''));

CREATE POLICY support_people_practice_select ON support_people
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- Staff end access through an Erasure or a merge and never give it: no
-- INSERT, and no state but 'removed'.
CREATE POLICY support_people_practice_end ON support_people
    FOR UPDATE
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid AND state = 'removed');

CREATE POLICY support_people_notification_worker ON support_people
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- ---------------------------------------------------------------------
-- What a Support Person's own session may ask. Each is SECURITY DEFINER for
-- 00111's reason: a policy's inline subquery is planned into every query
-- that reads the table.
-- ---------------------------------------------------------------------

-- +goose StatementBegin
CREATE FUNCTION support_person_reaches_engagement(target_engagement_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM support_people sp
         WHERE sp.engagement_id = target_engagement_id
           AND sp.state = 'accepted'
           AND sp.identity_uid = NULLIF(current_setting('app.current_identity_uid', true), '')
    )
$$;

CREATE FUNCTION support_person_sees_messages() RETURNS boolean
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM support_people sp
         WHERE sp.id = NULLIF(current_setting('app.current_support_person_id', true), '')::uuid
           AND sp.state = 'accepted'
           AND sp.sees_messages
    )
$$;

-- Whose care it is, for the list a Support Person lands on.
CREATE FUNCTION support_person_care_of(target_engagement_id uuid)
RETURNS TABLE (given_name text, preferred_name text, family_name text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT c.given_name, c.preferred_name, c.family_name
      FROM support_people sp
      JOIN engagements e ON e.id = sp.engagement_id
      JOIN clients c ON c.id = e.client_id
     WHERE sp.engagement_id = target_engagement_id
       AND sp.state = 'accepted'
       AND sp.identity_uid = NULLIF(current_setting('app.current_identity_uid', true), '')
$$;

-- The name on a Message or an Activity entry, for a reader at the same
-- Practice or on the same Engagement.
CREATE FUNCTION support_person_name(target_support_person_id uuid) RETURNS text
    LANGUAGE sql SECURITY DEFINER STABLE STRICT
    SET search_path = public, pg_temp
AS $$
    SELECT sp.name
      FROM support_people sp
      JOIN engagements e ON e.id = sp.engagement_id
     WHERE sp.id = target_support_person_id
       AND (sp.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
            OR e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid)
$$;

-- An accept runs before there is a session, so no policy admits either half:
-- the Portal Account this address already has, and whether it is the login of
-- the Client whose care it is.
CREATE FUNCTION support_person_account_for_accept(p_sign_in_address text, p_engagement_id uuid)
RETURNS TABLE (identifier text, is_the_client boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT pa.identifier,
           EXISTS (
               SELECT 1 FROM client_portal_users pu
                 JOIN engagements e ON e.client_id = pu.client_id
                WHERE e.id = p_engagement_id AND pu.identity_uid = pa.identifier
           )
      FROM portal_accounts pa
     WHERE lower(pa.sign_in_address) = lower(p_sign_in_address)
$$;

-- 00108's function, now counting a Support Person's access too, so neither
-- kind of link takes a login the other still uses.
CREATE OR REPLACE FUNCTION portal_account_reaches_a_live_client(p_identifier text)
RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM client_portal_users pu
          JOIN clients c ON c.id = pu.client_id
         WHERE pu.identity_uid = p_identifier
           AND c.erased_at IS NULL
    ) OR EXISTS (
        SELECT 1 FROM support_people sp
         WHERE sp.identity_uid = p_identifier
           AND sp.state = 'accepted'
    )
$$;

-- Deletes a login that reaches nothing, with its Feedback, and says whether
-- it did. A login anybody is still reached through is left alone, so it is
-- safe whoever calls it. The caller ends the sessions.
CREATE FUNCTION release_unreached_portal_account(p_identifier text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows integer;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext(p_identifier));
    IF portal_account_reaches_a_live_client(p_identifier) THEN
        RETURN false;
    END IF;
    WITH gone AS (
        DELETE FROM feedback WHERE portal_account = p_identifier RETURNING issue_number
    )
    INSERT INTO feedback_issue_outbox (act, issue_number)
    SELECT 'close_erased', issue_number FROM gone WHERE issue_number IS NOT NULL
    ON CONFLICT (issue_number) WHERE status = 'pending' AND act = 'close_erased' DO NOTHING;
    DELETE FROM portal_accounts WHERE identifier = p_identifier;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN v_rows > 0;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION support_person_reaches_engagement(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_person_reaches_engagement(uuid) TO app_runtime;
REVOKE EXECUTE ON FUNCTION support_person_sees_messages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_person_sees_messages() TO app_runtime;
REVOKE EXECUTE ON FUNCTION support_person_care_of(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_person_care_of(uuid) TO app_runtime;
REVOKE EXECUTE ON FUNCTION support_person_name(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_person_name(uuid) TO app_runtime;
REVOKE EXECUTE ON FUNCTION support_person_account_for_accept(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_person_account_for_accept(text, uuid) TO app_runtime;
REVOKE EXECUTE ON FUNCTION release_unreached_portal_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION release_unreached_portal_account(text) TO app_runtime;

CREATE POLICY engagements_support_person_identity_visibility ON engagements
    FOR SELECT
    USING (
        NULLIF(current_setting('app.current_practice_id', true), '') IS NULL
        AND NULLIF(current_setting('app.current_client_id', true), '') IS NULL
        AND support_person_reaches_engagement(engagements.id)
    );

-- ---------------------------------------------------------------------
-- Who wrote a Message. sender_type stays 'client', the family's side of the
-- thread, so "waiting on a reply" counts it; support_person_id says it was
-- not the Client.
-- ---------------------------------------------------------------------
ALTER TABLE messages ADD COLUMN support_person_id uuid REFERENCES support_people (id)
    CONSTRAINT messages_support_person_side CHECK (support_person_id IS NULL OR sender_type = 'client');

CREATE POLICY messages_support_person ON messages AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL OR support_person_sees_messages())
    WITH CHECK (
        support_person_id IS NOT DISTINCT FROM NULLIF(current_setting('app.current_support_person_id', true), '')::uuid
        AND (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL OR support_person_sees_messages())
    );

-- ---------------------------------------------------------------------
-- The second fence. The first is the router's: a portal route refuses a
-- Support Person unless it says otherwise. These refuse the rows themselves.
-- api/internal/rlsguardrail's support_person_test.go fails when a table a
-- Client's session can read is neither here nor named as open.
-- ---------------------------------------------------------------------
CREATE POLICY contracts_no_support_person ON contracts AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY contract_void_requests_no_support_person ON contract_void_requests AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY invoices_no_support_person ON invoices AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY payments_no_support_person ON payments AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY superbills_no_support_person ON superbills AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY superbill_lines_no_support_person ON superbill_lines AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY superbill_payments_no_support_person ON superbill_payments AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY payer_periods_no_support_person ON payer_periods AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY visit_requests_no_support_person ON visit_requests AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY visit_list_items_no_support_person ON visit_list_items AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY activity_no_support_person ON activity AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY notification_preferences_no_support_person ON notification_preferences AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY push_subscriptions_no_support_person ON push_subscriptions AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);

-- ---------------------------------------------------------------------
-- A Support Person's own acts in the Activity log.
-- ---------------------------------------------------------------------
ALTER TABLE activity ADD COLUMN actor_support_person_id uuid REFERENCES support_people (id);

ALTER TABLE activity DROP CONSTRAINT activity_actor;
ALTER TABLE activity ADD CONSTRAINT activity_actor CHECK (
    (actor_kind = 'staff') = (actor_staff_id IS NOT NULL)
    AND (actor_kind = 'client') = (actor_client_id IS NOT NULL)
    AND (actor_kind = 'operator') = (actor_operator_act_id IS NOT NULL)
    AND (actor_kind = 'support_person') = (actor_support_person_id IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- The invitation goes out on the outbox every portal invitation uses.
-- ---------------------------------------------------------------------
ALTER TABLE portal_invite_outbox ALTER COLUMN client_portal_user_id DROP NOT NULL;
ALTER TABLE portal_invite_outbox ADD COLUMN support_person_id uuid REFERENCES support_people (id);
ALTER TABLE portal_invite_outbox ADD CONSTRAINT portal_invite_outbox_one_invitation
    CHECK (num_nonnulls(client_portal_user_id, support_person_id) = 1);
CREATE UNIQUE INDEX portal_invite_outbox_one_pending_support_person
    ON portal_invite_outbox (support_person_id)
    WHERE status = 'pending' AND support_person_id IS NOT NULL;

-- +goose Down
DELETE FROM portal_invite_outbox WHERE support_person_id IS NOT NULL;
ALTER TABLE portal_invite_outbox DROP COLUMN support_person_id;
ALTER TABLE portal_invite_outbox ALTER COLUMN client_portal_user_id SET NOT NULL;
DELETE FROM activity WHERE actor_support_person_id IS NOT NULL;
ALTER TABLE activity DROP CONSTRAINT activity_actor;
ALTER TABLE activity DROP COLUMN actor_support_person_id;
ALTER TABLE activity ADD CONSTRAINT activity_actor CHECK (
    (actor_kind = 'staff' AND actor_staff_id IS NOT NULL AND actor_client_id IS NULL AND actor_operator_act_id IS NULL)
    OR (actor_kind = 'client' AND actor_client_id IS NOT NULL AND actor_staff_id IS NULL AND actor_operator_act_id IS NULL)
    OR (actor_kind = 'system' AND actor_staff_id IS NULL AND actor_client_id IS NULL AND actor_operator_act_id IS NULL)
    OR (actor_kind = 'operator' AND actor_operator_act_id IS NOT NULL AND actor_staff_id IS NULL AND actor_client_id IS NULL)
);
DROP POLICY contracts_no_support_person ON contracts;
DROP POLICY contract_void_requests_no_support_person ON contract_void_requests;
DROP POLICY invoices_no_support_person ON invoices;
DROP POLICY payments_no_support_person ON payments;
DROP POLICY superbills_no_support_person ON superbills;
DROP POLICY superbill_lines_no_support_person ON superbill_lines;
DROP POLICY superbill_payments_no_support_person ON superbill_payments;
DROP POLICY payer_periods_no_support_person ON payer_periods;
DROP POLICY visit_requests_no_support_person ON visit_requests;
DROP POLICY visit_list_items_no_support_person ON visit_list_items;
DROP POLICY activity_no_support_person ON activity;
DROP POLICY notification_preferences_no_support_person ON notification_preferences;
DROP POLICY push_subscriptions_no_support_person ON push_subscriptions;
DROP POLICY messages_support_person ON messages;
DELETE FROM messages WHERE support_person_id IS NOT NULL;
ALTER TABLE messages DROP COLUMN support_person_id;
DROP POLICY engagements_support_person_identity_visibility ON engagements;
DROP FUNCTION release_unreached_portal_account(text);
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION portal_account_reaches_a_live_client(p_identifier text)
RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM client_portal_users pu
          JOIN clients c ON c.id = pu.client_id
         WHERE pu.identity_uid = p_identifier
           AND c.erased_at IS NULL
    )
$$;
-- +goose StatementEnd
DROP FUNCTION support_person_account_for_accept(text, uuid);
DROP FUNCTION support_person_name(uuid);
DROP FUNCTION support_person_care_of(uuid);
DROP FUNCTION support_person_sees_messages();
DROP FUNCTION support_person_reaches_engagement(uuid);
DROP TABLE support_people;
DROP TYPE support_person_removed_by;
DROP TYPE support_person_state;
