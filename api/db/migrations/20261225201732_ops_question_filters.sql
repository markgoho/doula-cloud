-- +goose Up
-- The list of questions takes several filters at once. A question is answered
-- or turned away, never both, so those two together find either one; a mark
-- narrows what they leave.
DROP FUNCTION ops_qa_questions(text, text[], timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_qa_questions(p_filters text[], p_words text[], p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (id uuid, question text, asked_at timestamptz, kind text, outcome text,
               previous_question text, fix_this boolean, write_about_this boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT q.id, q.question, q.asked_at, q.kind, q.outcome,
           (SELECT p.question FROM qa_questions p WHERE p.id = q.previous_id),
           EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = 'fix_this'),
           EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = 'write_about_this')
      FROM qa_questions q
     WHERE (p_after_at IS NULL OR (q.asked_at, q.id) < (p_after_at, p_after_id))
       AND (NOT p_filters && ARRAY['answered', 'turned_away']
            OR CASE q.outcome WHEN 'answered' THEN 'answered' ELSE 'turned_away' END = ANY (p_filters))
       AND NOT EXISTS (SELECT 1 FROM unnest(p_filters) f
                        WHERE f NOT IN ('answered', 'turned_away')
                          AND NOT EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = f))
       AND NOT EXISTS (SELECT 1 FROM unnest(p_words) w
                        WHERE strpos(lower(q.question || ' ' || q.answer), lower(w)) = 0)
     ORDER BY q.asked_at DESC, q.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_qa_questions(text[], text[], timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_qa_questions(text[], text[], timestamptz, uuid, integer) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_qa_questions(text[], text[], timestamptz, uuid, integer);

-- +goose StatementBegin
CREATE FUNCTION ops_qa_questions(p_filter text, p_words text[], p_after_at timestamptz, p_after_id uuid, p_limit integer)
RETURNS TABLE (id uuid, question text, asked_at timestamptz, kind text, outcome text,
               previous_question text, fix_this boolean, write_about_this boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT q.id, q.question, q.asked_at, q.kind, q.outcome,
           (SELECT p.question FROM qa_questions p WHERE p.id = q.previous_id),
           EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = 'fix_this'),
           EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = 'write_about_this')
      FROM qa_questions q
     WHERE (p_after_at IS NULL OR (q.asked_at, q.id) < (p_after_at, p_after_id))
       AND CASE p_filter
               WHEN 'all' THEN true
               WHEN 'answered' THEN q.outcome = 'answered'
               WHEN 'turned_away' THEN q.outcome <> 'answered'
               ELSE EXISTS (SELECT 1 FROM qa_question_marks m WHERE m.question_id = q.id AND m.mark = p_filter)
           END
       AND NOT EXISTS (SELECT 1 FROM unnest(p_words) w
                        WHERE strpos(lower(q.question || ' ' || q.answer), lower(w)) = 0)
     ORDER BY q.asked_at DESC, q.id DESC
     LIMIT p_limit
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION ops_qa_questions(text, text[], timestamptz, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_qa_questions(text, text[], timestamptz, uuid, integer) TO ops_runtime;
