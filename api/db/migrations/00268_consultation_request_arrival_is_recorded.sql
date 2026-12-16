-- +goose Up
-- #3623: a Consultation Request arriving writes an Activity entry, so the
-- Practice's activity says when it came in. Restated from 00187 with the
-- same signature, so its grants survive; the one addition is the INSERT
-- into activity after the request itself.
--
-- The actor is system: the sender is neither a Staff member nor a Client
-- (ADR-0022's four kinds). The diff is empty. The sender's name is read by
-- joining the request, never copied here, because activity is append-only
-- and a dismissal deletes the request's details.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION consultation_request_receive(
    p_slug text, p_name text, p_email text, p_phone text, p_message text, p_now timestamptz
) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_practice uuid;
    v_digest   text;
    v_id       uuid;
BEGIN
    SELECT p.id INTO v_practice
      FROM practices p
      JOIN practice_request_links l ON l.practice_id = p.id
     WHERE p.slug = p_slug AND l.enabled AND p.standing = 'active';
    IF v_practice IS NULL THEN
        RETURN 'closed';
    END IF;

    v_digest := encode(sha256(convert_to(
        v_practice::text || chr(31) || lower(p_email) || chr(31) || coalesce(p_message, ''), 'UTF8')), 'hex');

    -- Two identical posts at once (a double-clicked button) take turns, so
    -- the second one sees the first.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_digest, 0));

    IF EXISTS (SELECT 1 FROM consultation_requests
                WHERE practice_id = v_practice AND dedupe_digest = v_digest
                  AND state = 'waiting' AND received_at > p_now - interval '24 hours') THEN
        RETURN 'duplicate';
    END IF;

    INSERT INTO consultation_requests (practice_id, name, email, phone, message, dedupe_digest, received_at)
    VALUES (v_practice, p_name, p_email, p_phone, p_message, v_digest, p_now)
    RETURNING id INTO v_id;

    INSERT INTO consultation_request_outbox (request_id, staff_id, next_attempt_at, created_at)
    SELECT v_id, m.staff_id, p_now, p_now
      FROM practice_memberships m
     WHERE m.practice_id = v_practice AND m.roles && ARRAY['owner', 'admin']::practice_role[];

    INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, created_at)
    VALUES (v_practice, 'consultation_request', v_id, 'consultation_request_received', '{}', 'system', p_now);

    RETURN 'stored';
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION consultation_request_receive(
    p_slug text, p_name text, p_email text, p_phone text, p_message text, p_now timestamptz
) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_practice uuid;
    v_digest   text;
    v_id       uuid;
BEGIN
    SELECT p.id INTO v_practice
      FROM practices p
      JOIN practice_request_links l ON l.practice_id = p.id
     WHERE p.slug = p_slug AND l.enabled AND p.standing = 'active';
    IF v_practice IS NULL THEN
        RETURN 'closed';
    END IF;

    v_digest := encode(sha256(convert_to(
        v_practice::text || chr(31) || lower(p_email) || chr(31) || coalesce(p_message, ''), 'UTF8')), 'hex');

    PERFORM pg_advisory_xact_lock(hashtextextended(v_digest, 0));

    IF EXISTS (SELECT 1 FROM consultation_requests
                WHERE practice_id = v_practice AND dedupe_digest = v_digest
                  AND state = 'waiting' AND received_at > p_now - interval '24 hours') THEN
        RETURN 'duplicate';
    END IF;

    INSERT INTO consultation_requests (practice_id, name, email, phone, message, dedupe_digest, received_at)
    VALUES (v_practice, p_name, p_email, p_phone, p_message, v_digest, p_now)
    RETURNING id INTO v_id;

    INSERT INTO consultation_request_outbox (request_id, staff_id, next_attempt_at, created_at)
    SELECT v_id, m.staff_id, p_now, p_now
      FROM practice_memberships m
     WHERE m.practice_id = v_practice AND m.roles && ARRAY['owner', 'admin']::practice_role[];

    RETURN 'stored';
END
$$;
-- +goose StatementEnd
