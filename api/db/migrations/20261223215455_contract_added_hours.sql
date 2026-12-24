-- +goose Up
-- #4284, ADR-0084: hours added to a signed Contract sold by the hour. The
-- Contract keeps the hours it was signed with. Each addition is its own row,
-- frozen when Staff add it, and counts once the Client has signed for it.
CREATE TYPE contract_added_hours_state AS ENUM ('waiting', 'agreed', 'withdrawn');

CREATE TABLE contract_added_hours (
    id                           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id                  uuid NOT NULL REFERENCES practices (id),
    engagement_id                uuid NOT NULL REFERENCES engagements (id),
    contract_id                  uuid NOT NULL REFERENCES contracts (id),
    state                        contract_added_hours_state NOT NULL DEFAULT 'waiting',
    minutes                      bigint NOT NULL CHECK (minutes >= 0),
    overnight_minutes            bigint CHECK (overnight_minutes >= 0),
    hourly_cents                 bigint NOT NULL CHECK (hourly_cents > 0),
    overnight_hourly_cents       bigint CHECK (overnight_hourly_cents > 0),
    amount_cents                 bigint NOT NULL CHECK (amount_cents > 0),
    contract_amount_before_cents bigint NOT NULL,
    contract_amount_after_cents  bigint NOT NULL,
    added_by                     uuid NOT NULL REFERENCES staff (id),
    added_at                     timestamptz NOT NULL,
    withdrawn_by                 uuid REFERENCES staff (id),
    withdrawn_at                 timestamptz,
    withdrawn_by_erasure         boolean NOT NULL DEFAULT false,
    signer_full_name             text,
    signer_attestation           boolean,
    signed_at                    timestamptz,
    signer_ip                    text,
    signed_pdf_object_path       text,
    CONSTRAINT contract_added_hours_shape CHECK (
        (overnight_minutes IS NULL) = (overnight_hourly_cents IS NULL)
        AND minutes + COALESCE(overnight_minutes, 0) > 0
    ),
    CONSTRAINT contract_added_hours_total CHECK (
        contract_amount_after_cents = contract_amount_before_cents + amount_cents
    ),
    -- The price is the difference between two totals, each rounded once for
    -- each rate (carehours.Price), so it can be a cent off for each rate.
    CONSTRAINT contract_added_hours_amount_agrees_with_hours CHECK (
        abs(amount_cents * 60 - minutes * hourly_cents
            - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 120
    ),
    CONSTRAINT contract_added_hours_matches_state CHECK (
        CASE state
            WHEN 'agreed' THEN
                signer_full_name IS NOT NULL AND signer_attestation IS TRUE
                AND signed_at IS NOT NULL AND signed_pdf_object_path IS NOT NULL
            ELSE
                num_nonnulls(signer_full_name, signer_attestation, signed_at, signer_ip, signed_pdf_object_path) = 0
        END
        AND (state = 'withdrawn') = (withdrawn_at IS NOT NULL)
        AND (state = 'withdrawn') = (withdrawn_by IS NOT NULL OR withdrawn_by_erasure)
    )
);

CREATE UNIQUE INDEX contract_added_hours_one_waiting ON contract_added_hours (contract_id) WHERE state = 'waiting';
CREATE INDEX contract_added_hours_contract ON contract_added_hours (contract_id, added_at);
CREATE INDEX contract_added_hours_engagement ON contract_added_hours (engagement_id);

-- What the Client reads is what the Client signs: no row changes after it is
-- added but to be agreed or withdrawn, once.
-- +goose StatementBegin
CREATE FUNCTION contract_added_hours_frozen() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
DECLARE
    outcome text[] := ARRAY['state', 'withdrawn_by', 'withdrawn_at', 'withdrawn_by_erasure',
        'signer_full_name', 'signer_attestation', 'signed_at', 'signer_ip', 'signed_pdf_object_path'];
BEGIN
    IF OLD.state <> 'waiting' OR (to_jsonb(NEW) - outcome) IS DISTINCT FROM (to_jsonb(OLD) - outcome) THEN
        RAISE EXCEPTION 'hours added to a Contract are only agreed or withdrawn, once';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION contract_added_hours_fit_contract() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM contracts c JOIN engagements e ON e.id = c.engagement_id
         WHERE c.id = NEW.contract_id AND c.status = 'signed'
           AND e.id = NEW.engagement_id AND e.practice_id = NEW.practice_id
           AND c.hourly_cents = NEW.hourly_cents
           AND c.overnight_hourly_cents IS NOT DISTINCT FROM NEW.overnight_hourly_cents
           AND c.amount_cents = NEW.contract_amount_before_cents
    ) THEN
        RAISE EXCEPTION 'hours are added to a signed Contract sold by the hour, at its own rates and price';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER contract_added_hours_frozen BEFORE UPDATE ON contract_added_hours
    FOR EACH ROW EXECUTE FUNCTION contract_added_hours_frozen();
CREATE TRIGGER contract_added_hours_fit_contract BEFORE INSERT ON contract_added_hours
    FOR EACH ROW EXECUTE FUNCTION contract_added_hours_fit_contract();

GRANT SELECT, INSERT, UPDATE ON contract_added_hours TO app_runtime;

ALTER TABLE contract_added_hours ENABLE ROW LEVEL SECURITY;

-- A Practice adds and withdraws. Only client_agree_added_hours agrees.
CREATE POLICY contract_added_hours_practice_reads ON contract_added_hours FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY contract_added_hours_practice_adds ON contract_added_hours FOR INSERT
    WITH CHECK (state = 'waiting' AND practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY contract_added_hours_practice_withdraws ON contract_added_hours FOR UPDATE
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (state = 'withdrawn' AND practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY contract_added_hours_client_reads ON contract_added_hours FOR SELECT
    USING (
        NULLIF(current_setting('app.current_client_id', true), '') IS NOT NULL
        AND client_portal_sees_contract(contract_id)
    );
CREATE POLICY contract_added_hours_no_support_person ON contract_added_hours AS RESTRICTIVE
    USING (NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL);
CREATE POLICY contract_added_hours_notification_worker ON contract_added_hours FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

-- amount_cents stays the Contract's price, the one every reader reads.
-- added_cents is how much of it was agreed after the Contract was signed, so
-- the signed words still state the price they were signed at.
-- included_minutes_overridden marks included hours set for one Client, which
-- a change to the rate card leaves alone.
ALTER TABLE contracts
    ADD COLUMN added_cents bigint NOT NULL DEFAULT 0,
    ADD COLUMN included_minutes_overridden boolean NOT NULL DEFAULT false;
ALTER TABLE contracts DROP CONSTRAINT contracts_amount_agrees_with_hours;
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    CASE WHEN hourly_cents IS NULL THEN added_cents = 0
    ELSE added_cents >= 0
         AND abs((amount_cents - added_cents) * 60
                 - postpartum_minutes * hourly_cents
                 - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60
    END
);

-- A Client has no UPDATE on a signed Contract, and this gives none: the two
-- functions reach only an addition to a Contract of the Client whose session
-- it is, never for a Support Person. The first locks in the order
-- contracts' lockContractRow names, and returns nothing.
-- +goose StatementBegin
CREATE FUNCTION client_hold_added_hours(p_id uuid)
RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    self uuid := NULLIF(current_setting('app.current_client_id', true), '')::uuid;
BEGIN
    IF NULLIF(current_setting('app.current_support_person_id', true), '') IS NOT NULL THEN
        RETURN;
    END IF;
    PERFORM client_hold_own_record();
    PERFORM 1 FROM contracts c JOIN engagements e ON e.id = c.engagement_id
      WHERE c.id = (SELECT contract_id FROM contract_added_hours WHERE id = p_id) AND e.client_id = self
        FOR NO KEY UPDATE OF c;
    PERFORM 1 FROM contract_added_hours h JOIN engagements e ON e.id = h.engagement_id
      WHERE h.id = p_id AND e.client_id = self
        FOR NO KEY UPDATE OF h;
END
$$;
-- +goose StatementEnd

-- The one place an addition is agreed, and the one place a signed Contract's
-- price rises.
-- +goose StatementBegin
CREATE FUNCTION client_agree_added_hours(p_id uuid, p_full_name text, p_attestation boolean, p_at timestamptz, p_ip text, p_path text)
RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    self  uuid := NULLIF(current_setting('app.current_client_id', true), '')::uuid;
    added contract_added_hours;
BEGIN
    PERFORM client_hold_added_hours(p_id);
    UPDATE contract_added_hours h
       SET state = 'agreed', signer_full_name = p_full_name, signer_attestation = p_attestation,
           signed_at = p_at, signer_ip = p_ip, signed_pdf_object_path = p_path
      FROM engagements e
     WHERE h.id = p_id AND h.state = 'waiting' AND e.id = h.engagement_id AND e.client_id = self
       AND NULLIF(current_setting('app.current_support_person_id', true), '') IS NULL
    RETURNING h.* INTO added;
    UPDATE contracts
       SET amount_cents = added.contract_amount_after_cents, added_cents = added_cents + added.amount_cents,
           amount_changed_at = p_at
     WHERE id = added.contract_id AND status = 'signed' AND amount_cents = added.contract_amount_before_cents;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'these hours are not waiting for this Client to agree to';
    END IF;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION client_hold_added_hours(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION client_agree_added_hours(uuid, text, boolean, timestamptz, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION client_hold_added_hours(uuid) TO app_runtime;
GRANT EXECUTE ON FUNCTION client_agree_added_hours(uuid, text, boolean, timestamptz, text, text) TO app_runtime;

-- What was bought is what the Contract was signed with and every addition
-- agreed since. This is the only place that adds them.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagement_hours_bought(target_engagement_id uuid)
RETURNS TABLE (minutes bigint, overnight_minutes bigint, tells_overnight boolean, included boolean)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT c.postpartum_minutes + a.minutes, COALESCE(c.overnight_minutes, 0) + a.overnight_minutes,
           c.overnight_hourly_cents IS NOT NULL, c.hourly_cents IS NULL
    FROM engagements e
    JOIN contracts c ON c.engagement_id = e.id
    CROSS JOIN LATERAL (
        SELECT COALESCE(sum(h.minutes), 0)::bigint AS minutes, COALESCE(sum(h.overnight_minutes), 0)::bigint AS overnight_minutes
        FROM contract_added_hours h
        WHERE h.contract_id = c.id AND h.state = 'agreed'
    ) a
    WHERE e.id = target_engagement_id
      AND c.status = 'signed'
      AND c.postpartum_minutes IS NOT NULL
      AND (
          e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
          OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
      )
$$;
-- +goose StatementEnd

-- From 20261223184752, with the signed record of added hours: it is stored
-- under its Contract, so the sweep keeps what either row names.
CREATE OR REPLACE FUNCTION objects_no_row_names(p_paths text[])
RETURNS SETOF text
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    WITH split AS (
        SELECT path, split_part(path, '/', 1) AS kind,
               split_part(path, '/', CASE WHEN split_part(path, '/', 1) IN ('contracts', 'enrollment-tasks') THEN 3 ELSE 2 END) AS owner
          FROM unnest(p_paths) AS path
    ), stored AS MATERIALIZED (
        SELECT path, kind, CASE WHEN pg_input_is_valid(owner, 'uuid') THEN owner::uuid END AS owner_id FROM split
    )
    SELECT s.path FROM stored s JOIN contracts c ON c.id = s.owner_id
     WHERE s.kind = 'contracts' AND s.path IS DISTINCT FROM c.signed_pdf_object_path
       AND NOT EXISTS (SELECT 1 FROM contract_added_hours h WHERE h.contract_id = c.id AND h.signed_pdf_object_path = s.path)
    UNION ALL
    SELECT s.path FROM stored s JOIN engagements e ON e.id = s.owner_id
     WHERE s.kind = 'messages'
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.engagement_id = e.id AND m.attachment_object_path = s.path)
    UNION ALL
    SELECT s.path FROM stored s JOIN payer_enrollment_tasks t ON t.id = s.owner_id
     WHERE s.kind = 'enrollment-tasks' AND s.path IS DISTINCT FROM t.signed_copy_path
    UNION ALL
    SELECT s.path FROM stored s JOIN staff st ON st.id = s.owner_id
     WHERE s.kind = 'staff-pictures'
       AND s.path IS DISTINCT FROM 'staff-pictures/' || st.id || '/' || st.picture_version || '.jpg'
$$;

-- From 00184: an Erasure also withdraws the hours nobody can now agree to.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION redact_client_record(p_client uuid, p_at timestamptz, p_by_kind activity_actor_kind, p_by_staff uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    redacted integer;
BEGIN
    UPDATE clients SET
        given_name = 'Erased Client', family_name = NULL, preferred_name = NULL,
        email = NULL, phone = NULL,
        address_line1 = NULL, address_line2 = NULL, address_locality = NULL,
        address_region = NULL, address_postal_code = NULL, date_of_birth = NULL,
        field_values = '{}'::jsonb,
        erased_at = p_at, erased_by_kind = p_by_kind, erased_by_staff_id = p_by_staff
     WHERE id = p_client
       AND erased_at IS NULL;
    GET DIAGNOSTICS redacted = ROW_COUNT;

    IF redacted = 1 THEN
        WITH voided AS (
            UPDATE contracts c
               SET status = 'voided', voided_at = p_at, voided_by_erasure = true
              FROM engagements e
             WHERE e.id = c.engagement_id
               AND e.client_id = p_client
               AND c.status IN ('draft', 'sent')
            RETURNING e.practice_id, c.engagement_id
        )
        INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
        SELECT practice_id, 'engagement', engagement_id, 'contract_voided_by_erasure', '{}'::jsonb, p_by_kind, p_by_staff, p_at
          FROM voided;

        WITH withdrawn AS (
            UPDATE contract_added_hours h
               SET state = 'withdrawn', withdrawn_at = p_at, withdrawn_by_erasure = true
              FROM engagements e
             WHERE e.id = h.engagement_id
               AND e.client_id = p_client
               AND h.state = 'waiting'
            RETURNING h.practice_id, h.engagement_id, h.contract_id, h.minutes, h.overnight_minutes
        )
        INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
        SELECT practice_id, 'engagement', engagement_id, 'contract_hours_withdrawn',
               jsonb_strip_nulls(jsonb_build_object('contractId', contract_id, 'minutes', minutes, 'overnightMinutes', overnight_minutes)),
               p_by_kind, p_by_staff, p_at
          FROM withdrawn;
    END IF;
    RETURN redacted;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION redact_client_record(p_client uuid, p_at timestamptz, p_by_kind activity_actor_kind, p_by_staff uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    redacted integer;
BEGIN
    UPDATE clients SET
        given_name = 'Erased Client', family_name = NULL, preferred_name = NULL,
        email = NULL, phone = NULL,
        address_line1 = NULL, address_line2 = NULL, address_locality = NULL,
        address_region = NULL, address_postal_code = NULL, date_of_birth = NULL,
        field_values = '{}'::jsonb,
        erased_at = p_at, erased_by_kind = p_by_kind, erased_by_staff_id = p_by_staff
     WHERE id = p_client
       AND erased_at IS NULL;
    GET DIAGNOSTICS redacted = ROW_COUNT;

    IF redacted = 1 THEN
        WITH voided AS (
            UPDATE contracts c
               SET status = 'voided', voided_at = p_at, voided_by_erasure = true
              FROM engagements e
             WHERE e.id = c.engagement_id
               AND e.client_id = p_client
               AND c.status IN ('draft', 'sent')
            RETURNING e.practice_id, c.engagement_id
        )
        INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
        SELECT practice_id, 'engagement', engagement_id, 'contract_voided_by_erasure', '{}'::jsonb, p_by_kind, p_by_staff, p_at
          FROM voided;
    END IF;
    RETURN redacted;
END;
$$;
-- +goose StatementEnd

CREATE OR REPLACE FUNCTION objects_no_row_names(p_paths text[])
RETURNS SETOF text
    LANGUAGE sql STABLE
    SET search_path = public, pg_temp
AS $$
    WITH split AS (
        SELECT path, split_part(path, '/', 1) AS kind,
               split_part(path, '/', CASE WHEN split_part(path, '/', 1) IN ('contracts', 'enrollment-tasks') THEN 3 ELSE 2 END) AS owner
          FROM unnest(p_paths) AS path
    ), stored AS MATERIALIZED (
        SELECT path, kind, CASE WHEN pg_input_is_valid(owner, 'uuid') THEN owner::uuid END AS owner_id FROM split
    )
    SELECT s.path FROM stored s JOIN contracts c ON c.id = s.owner_id
     WHERE s.kind = 'contracts' AND s.path IS DISTINCT FROM c.signed_pdf_object_path
    UNION ALL
    SELECT s.path FROM stored s JOIN engagements e ON e.id = s.owner_id
     WHERE s.kind = 'messages'
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.engagement_id = e.id AND m.attachment_object_path = s.path)
    UNION ALL
    SELECT s.path FROM stored s JOIN payer_enrollment_tasks t ON t.id = s.owner_id
     WHERE s.kind = 'enrollment-tasks' AND s.path IS DISTINCT FROM t.signed_copy_path
    UNION ALL
    SELECT s.path FROM stored s JOIN staff st ON st.id = s.owner_id
     WHERE s.kind = 'staff-pictures'
       AND s.path IS DISTINCT FROM 'staff-pictures/' || st.id || '/' || st.picture_version || '.jpg'
$$;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagement_hours_bought(target_engagement_id uuid)
RETURNS TABLE (minutes bigint, overnight_minutes bigint, tells_overnight boolean, included boolean)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp
AS $$
    SELECT c.postpartum_minutes, COALESCE(c.overnight_minutes, 0),
           c.overnight_hourly_cents IS NOT NULL, c.hourly_cents IS NULL
    FROM engagements e
    JOIN contracts c ON c.engagement_id = e.id
    WHERE e.id = target_engagement_id
      AND c.status = 'signed'
      AND c.postpartum_minutes IS NOT NULL
      AND (
          e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
          OR e.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
      )
$$;
-- +goose StatementEnd

DROP FUNCTION client_agree_added_hours(uuid, text, boolean, timestamptz, text, text);
DROP FUNCTION client_hold_added_hours(uuid);
ALTER TABLE contracts DROP CONSTRAINT contracts_amount_agrees_with_hours;
ALTER TABLE contracts ADD CONSTRAINT contracts_amount_agrees_with_hours CHECK (
    hourly_cents IS NULL
    OR abs(amount_cents * 60
           - postpartum_minutes * hourly_cents
           - COALESCE(overnight_minutes * overnight_hourly_cents, 0)) <= 60
);
ALTER TABLE contracts
    DROP COLUMN included_minutes_overridden,
    DROP COLUMN added_cents;
DROP TABLE contract_added_hours;
DROP FUNCTION contract_added_hours_fit_contract();
DROP FUNCTION contract_added_hours_frozen();
DROP TYPE contract_added_hours_state;
