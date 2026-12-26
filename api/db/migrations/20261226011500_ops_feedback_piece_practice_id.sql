-- +goose Up
-- An opened piece of Feedback links to its Practice in ops, so the read now
-- returns the Practice's id beside its name (#4794).
-- previous revision: ops_feedback_piece is created again below with one more column, and the running code names the columns it reads (#4794)
DROP FUNCTION ops_feedback_piece(uuid);

-- +goose StatementBegin
CREATE FUNCTION ops_feedback_piece(p_feedback_id uuid)
RETURNS TABLE (
    id uuid, kind text, text text, page_url text, route_id text, app_build text, screen_width integer,
    browser text, sent_at timestamptz, roles text, from_portal boolean, issue_number integer,
    sender_name text, sender_email text, practice_name text, practice_id uuid,
    job_status text, attempt_count integer, last_error text, dead_letter_reason text
)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT f.id, f.kind::text, f.text, f.page_url, f.route_id, f.app_build, f.screen_width,
           f.browser, f.sent_at, array_to_string(f.roles, ','), f.portal_account IS NOT NULL, f.issue_number,
           CASE WHEN f.portal_account IS NULL THEN btrim(s.first_name || ' ' || s.last_name)
                ELSE NULLIF(trim(concat_ws(' ', COALESCE(c.preferred_name, c.given_name), c.family_name)), '') END,
           COALESCE(s.email, pa.sign_in_address), p.name, p.id,
           o.status::text, COALESCE(o.attempt_count, 0), o.last_error, o.dead_letter_reason::text
      FROM feedback f
      LEFT JOIN staff s ON s.id = f.staff_id
      LEFT JOIN portal_accounts pa ON pa.identifier = f.portal_account
      LEFT JOIN clients c ON c.id = f.client_id
      LEFT JOIN practices p ON p.id = f.practice_id
      LEFT JOIN LATERAL (
           SELECT j.status, j.attempt_count, j.last_error, j.dead_letter_reason
             FROM feedback_issue_outbox j
            WHERE j.feedback_id = f.id AND j.act = 'open'
            ORDER BY j.created_at DESC
            LIMIT 1
      ) o ON true
     WHERE f.id = p_feedback_id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_feedback_piece(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_feedback_piece(uuid) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_feedback_piece(uuid);

-- +goose StatementBegin
CREATE FUNCTION ops_feedback_piece(p_feedback_id uuid)
RETURNS TABLE (
    id uuid, kind text, text text, page_url text, route_id text, app_build text, screen_width integer,
    browser text, sent_at timestamptz, roles text, from_portal boolean, issue_number integer,
    sender_name text, sender_email text, practice_name text,
    job_status text, attempt_count integer, last_error text, dead_letter_reason text
)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT f.id, f.kind::text, f.text, f.page_url, f.route_id, f.app_build, f.screen_width,
           f.browser, f.sent_at, array_to_string(f.roles, ','), f.portal_account IS NOT NULL, f.issue_number,
           CASE WHEN f.portal_account IS NULL THEN btrim(s.first_name || ' ' || s.last_name)
                ELSE NULLIF(trim(concat_ws(' ', COALESCE(c.preferred_name, c.given_name), c.family_name)), '') END,
           COALESCE(s.email, pa.sign_in_address), p.name,
           o.status::text, COALESCE(o.attempt_count, 0), o.last_error, o.dead_letter_reason::text
      FROM feedback f
      LEFT JOIN staff s ON s.id = f.staff_id
      LEFT JOIN portal_accounts pa ON pa.identifier = f.portal_account
      LEFT JOIN clients c ON c.id = f.client_id
      LEFT JOIN practices p ON p.id = f.practice_id
      LEFT JOIN LATERAL (
           SELECT j.status, j.attempt_count, j.last_error, j.dead_letter_reason
             FROM feedback_issue_outbox j
            WHERE j.feedback_id = f.id AND j.act = 'open'
            ORDER BY j.created_at DESC
            LIMIT 1
      ) o ON true
     WHERE f.id = p_feedback_id
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_feedback_piece(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_feedback_piece(uuid) TO ops_runtime;
