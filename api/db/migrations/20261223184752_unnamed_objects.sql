-- +goose Up
-- #4335: which stored objects no row names, for the scheduled sweep to delete.
-- It replaces unnamed_signed_pdfs (#4292) and answers for every kind of
-- object the BFF stores:
--   contracts/<engagement>/<contract>/<file>
--   messages/<engagement>/<message>
--   enrollment-tasks/<practice>/<task>/<file>
--   staff-pictures/<staff>/<version>.jpg
-- A path of any other shape, or whose Contract, Engagement, task or Staff
-- member is not in this database, is never returned.
CREATE FUNCTION objects_no_row_names(p_paths text[])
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

-- An upload holds the advisory lock on its own path from before it starts
-- until its transaction ends (storedobject.Put), and no path is used twice.
-- So once this takes the lock, nothing can still commit a row that names the
-- path. The rows are read again by a second statement, after the locks: one
-- statement reads as of its start, and would miss a row committed since.
--
-- At most 200 paths a run, to bound the locks held and the time the deletes
-- take. The next run finds the rest.
--
-- SECURITY DEFINER, behind the drain's worker door, because it reads across
-- Practices.
-- +goose StatementBegin
CREATE FUNCTION unnamed_objects(p_paths text[])
RETURNS SETOF text
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_settled text[];
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'unnamed objects are read only by the scheduled sweep';
    END IF;

    SELECT array_agg(u.path) INTO v_settled
      FROM (SELECT path FROM objects_no_row_names(p_paths) AS path LIMIT 200) AS u
     WHERE pg_try_advisory_xact_lock(hashtextextended('stored-object|' || u.path, 0));

    RETURN QUERY SELECT path FROM objects_no_row_names(v_settled) AS path;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION objects_no_row_names(text[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION unnamed_objects(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION unnamed_objects(text[]) TO app_runtime;

DROP FUNCTION unnamed_signed_pdfs(text[]);

-- +goose Down
DROP FUNCTION unnamed_objects(text[]);
DROP FUNCTION objects_no_row_names(text[]);
-- +goose StatementBegin
CREATE FUNCTION unnamed_signed_pdfs(p_paths text[])
RETURNS SETOF text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'unnamed signed PDFs are read only by the scheduled sweep';
    END IF;

    RETURN QUERY
    WITH stored AS (
        SELECT path, split_part(path, '/', 3) AS contract_id FROM unnest(p_paths) AS path
    ), held AS MATERIALIZED (
        SELECT c.id, c.signed_pdf_object_path
          FROM contracts c
         WHERE EXISTS (
                   SELECT 1 FROM stored s
                    WHERE s.contract_id = c.id::text
                      AND s.path IS DISTINCT FROM c.signed_pdf_object_path)
           FOR NO KEY UPDATE OF c SKIP LOCKED
    )
    SELECT s.path
      FROM stored s
      JOIN held h ON h.id::text = s.contract_id
     WHERE s.path IS DISTINCT FROM h.signed_pdf_object_path;
END
$$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION unnamed_signed_pdfs(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION unnamed_signed_pdfs(text[]) TO app_runtime;
