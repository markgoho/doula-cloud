-- +goose Up
-- ops_qa_question_list took its place.
-- previous revision: ops_qa_questions unused since #4801
DROP FUNCTION ops_qa_questions(text, text[], timestamptz, uuid, integer);

-- +goose Down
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
