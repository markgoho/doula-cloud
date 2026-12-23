-- +goose Up
-- #4292: which of p_paths are Signed PDFs their own Contract does not name,
-- for the scheduled sweep to delete. A path is
-- contracts/<engagement>/<contract>/<file>.
--
-- A signature holds its Contract's row lock from before its upload until it
-- commits. SKIP LOCKED leaves out a Contract being signed, and the lock taken
-- here reads the row as the last signature left it, so a path returned is one
-- no signature can still commit. A path whose Contract is not in this database
-- is never returned.
--
-- SECURITY DEFINER, behind the drain's worker door, because it reads across
-- Practices.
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

-- +goose Down
DROP FUNCTION unnamed_signed_pdfs(text[]);
