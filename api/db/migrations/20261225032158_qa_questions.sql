-- +goose Up
-- #4574, ADR-0085: what the Q&A keeps. A question is asked on doula.cloud by
-- a person with no account, so none of this belongs to a Practice, and no
-- role holds a grant on either table: doula-api records, reads back and
-- sweeps through the functions below. A row never holds a name, an IP
-- address or a browser.

CREATE TABLE qa_questions (
    id                  uuid PRIMARY KEY,
    -- The words after email addresses, phone numbers and long numbers were
    -- taken out, and the answer exactly as it was shown.
    question            text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 4000),
    answer              text NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 12000),
    pages               text[] NOT NULL DEFAULT '{}',
    asked_at            timestamptz NOT NULL,
    -- The short name of a question that was pressed; NULL for a typed one.
    pressed_name        text CHECK (char_length(pressed_name) BETWEEN 1 AND 100),
    -- NULL when the question could not be sorted.
    kind                text CHECK (kind IN ('product', 'care', 'law', 'person', 'else')),
    outcome             text NOT NULL CHECK (outcome IN ('answered', 'turned_away', 'not_covered', 'failed')),
    failure             text CHECK (failure ~ '^[a-z_]{1,40}$'),
    source_version      text NOT NULL CHECK (char_length(source_version) BETWEEN 1 AND 100),
    -- Which model ran and what it cost, in billionths of a dollar: sorting
    -- one question costs less than a hundredth of a cent.
    sort_model          text,
    sort_cost_nanousd   bigint NOT NULL DEFAULT 0 CHECK (sort_cost_nanousd >= 0),
    answer_model        text,
    answer_host         text,
    answer_cost_nanousd bigint NOT NULL DEFAULT 0 CHECK (answer_cost_nanousd >= 0),
    -- The question asked just before this one on the page.
    previous_id         uuid REFERENCES qa_questions (id) ON DELETE SET NULL,
    CONSTRAINT qa_questions_failure_shape CHECK ((outcome = 'failed') = (failure IS NOT NULL)),
    CONSTRAINT qa_questions_previous_is_another CHECK (previous_id <> id)
);
CREATE INDEX qa_questions_asked_at_idx ON qa_questions (asked_at DESC, id DESC);
CREATE INDEX qa_questions_previous_id_idx ON qa_questions (previous_id);

COMMENT ON TABLE qa_questions IS
    'One question asked at doula.cloud/ask, with the answer shown (ADR-0085). Deleted 24 months after asked_at.';

-- What the models have cost, by UTC day and with no words in it, apart from
-- the questions: deleting a question must never reopen the money.
CREATE TABLE qa_spend_days (
    day           date PRIMARY KEY,
    spent_nanousd bigint NOT NULL CHECK (spent_nanousd >= 0)
);

-- +goose StatementBegin
CREATE FUNCTION qa_question_record(
    p_id uuid, p_question text, p_answer text, p_pages text[], p_asked_at timestamptz, p_pressed_name text,
    p_kind text, p_outcome text, p_failure text, p_source_version text,
    p_sort_model text, p_sort_cost_nanousd bigint,
    p_answer_model text, p_answer_host text, p_answer_cost_nanousd bigint, p_previous_id uuid
) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    INSERT INTO qa_questions (id, question, answer, pages, asked_at, pressed_name, kind, outcome, failure,
                              source_version, sort_model, sort_cost_nanousd, answer_model, answer_host,
                              answer_cost_nanousd, previous_id)
    VALUES (p_id, p_question, p_answer, p_pages, p_asked_at, p_pressed_name, p_kind, p_outcome, p_failure,
            p_source_version, p_sort_model, p_sort_cost_nanousd, p_answer_model, p_answer_host,
            p_answer_cost_nanousd,
            -- One deleted while this question was being answered is left out.
            (SELECT q.id FROM qa_questions q WHERE q.id = p_previous_id FOR KEY SHARE))
$$;
-- +goose StatementEnd

-- The questions a follow-up may lean on, oldest first: of the ids given,
-- those asked at p_since or later that did not fail.
-- +goose StatementBegin
CREATE FUNCTION qa_questions_earlier(p_ids uuid[], p_since timestamptz)
RETURNS TABLE (id uuid, question text, answer text)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT q.id, q.question, q.answer
      FROM qa_questions q
     WHERE q.id = ANY (p_ids) AND q.asked_at >= p_since AND q.outcome <> 'failed'
     ORDER BY q.asked_at, q.id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION qa_spend_add(p_at timestamptz, p_nanousd bigint)
RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    INSERT INTO qa_spend_days (day, spent_nanousd) VALUES ((p_at AT TIME ZONE 'UTC')::date, p_nanousd)
    ON CONFLICT (day) DO UPDATE SET spent_nanousd = qa_spend_days.spent_nanousd + excluded.spent_nanousd
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION qa_spend_read(p_at timestamptz)
RETURNS TABLE (day_nanousd bigint, total_nanousd bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT coalesce(sum(s.spent_nanousd) FILTER (WHERE s.day = (p_at AT TIME ZONE 'UTC')::date), 0)::bigint,
           coalesce(sum(s.spent_nanousd), 0)::bigint
      FROM qa_spend_days s
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION sweep_qa_questions(p_before timestamptz)
RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_deleted bigint;
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'questions are swept only by the scheduled sweep';
    END IF;
    DELETE FROM qa_questions WHERE asked_at < p_before;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END
$$;
-- +goose StatementEnd

-- This endpoint's rate-limit counters and refusals, which hold a raw IP
-- address, as sweep_consultation_request_rate_limits (00188) does for the
-- request link's. The three endpoint names start 'qa_question_'.
-- +goose StatementBegin
CREATE FUNCTION sweep_qa_question_rate_limits(p_before timestamptz)
RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_buckets bigint;
    v_refusals bigint;
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'question rate limits are swept only by the scheduled sweep';
    END IF;

    DELETE FROM rate_limit_buckets WHERE key LIKE 'qa\_question\_%' AND window_start < p_before;
    GET DIAGNOSTICS v_buckets = ROW_COUNT;
    DELETE FROM rate_limit_refusals WHERE endpoint LIKE 'qa\_question\_%' AND created_at < p_before;
    GET DIAGNOSTICS v_refusals = ROW_COUNT;
    RETURN v_buckets + v_refusals;
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION qa_question_record(uuid, text, text, text[], timestamptz, text, text, text, text, text, text, bigint, text, text, bigint, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION qa_questions_earlier(uuid[], timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION qa_spend_add(timestamptz, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION qa_spend_read(timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION sweep_qa_questions(timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION sweep_qa_question_rate_limits(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION qa_question_record(uuid, text, text, text[], timestamptz, text, text, text, text, text, text, bigint, text, text, bigint, uuid) TO app_runtime;
GRANT EXECUTE ON FUNCTION qa_questions_earlier(uuid[], timestamptz) TO app_runtime;
GRANT EXECUTE ON FUNCTION qa_spend_add(timestamptz, bigint) TO app_runtime;
GRANT EXECUTE ON FUNCTION qa_spend_read(timestamptz) TO app_runtime;
GRANT EXECUTE ON FUNCTION sweep_qa_questions(timestamptz) TO app_runtime;
GRANT EXECUTE ON FUNCTION sweep_qa_question_rate_limits(timestamptz) TO app_runtime;

-- +goose Down
DROP FUNCTION sweep_qa_question_rate_limits(timestamptz);
DROP FUNCTION sweep_qa_questions(timestamptz);
DROP FUNCTION qa_spend_read(timestamptz);
DROP FUNCTION qa_spend_add(timestamptz, bigint);
DROP FUNCTION qa_questions_earlier(uuid[], timestamptz);
DROP FUNCTION qa_question_record(uuid, text, text, text[], timestamptz, text, text, text, text, text, text, bigint, text, text, bigint, uuid);
DROP TABLE qa_spend_days;
DROP TABLE qa_questions;
