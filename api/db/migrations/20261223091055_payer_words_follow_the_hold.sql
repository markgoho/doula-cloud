-- +goose Up
-- #4073 (ADR-0031): the words a payer or the clearinghouse writes about a
-- Claim can name its Client, so they follow the Erasure hold the way the
-- returned file does. The codes, the amounts and the claim numbers stay.

-- doc with every free-text field a payer fills taken out, at any depth.
-- +goose StatementBegin
CREATE FUNCTION without_payer_words(doc jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF jsonb_typeof(doc) = 'array' THEN
        RETURN (SELECT COALESCE(jsonb_agg(without_payer_words(item) ORDER BY n), '[]')
                  FROM jsonb_array_elements(doc) WITH ORDINALITY AS items(item, n));
    ELSIF jsonb_typeof(doc) = 'object' THEN
        RETURN (SELECT COALESCE(jsonb_object_agg(key, without_payer_words(value)), '{}')
                  FROM jsonb_each(doc) WHERE key NOT IN ('message', 'description', 'Description', 'Category', 'Status'));
    END IF;
    RETURN doc;
END;
$$;
-- +goose StatementEnd

-- What DoulaCloud read from a returned file, without the words about the
-- Claims with these control numbers. A remittance names other Clients' Claims
-- too, and theirs stay.
-- +goose StatementBegin
CREATE FUNCTION claim_file_without_words(contents jsonb, control_numbers text[]) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN jsonb_typeof(contents -> 'Claims') = 'array' THEN
        jsonb_set(contents, '{Claims}', (
            SELECT COALESCE(jsonb_agg(CASE WHEN upper(btrim(claim ->> 'PatientControlNumber')) = ANY (control_numbers)
                                           THEN without_payer_words(claim) ELSE claim END ORDER BY n), '[]')
              FROM jsonb_array_elements(contents -> 'Claims') WITH ORDINALITY AS claims(claim, n)))
        ELSE without_payer_words(contents) END
$$;
-- +goose StatementEnd

-- A file is now found by its control numbers after its raw is gone, too.
DROP INDEX claim_files_raw_by_control_number;
CREATE INDEX claim_files_by_control_number ON claim_files USING gin (claim_file_control_numbers(contents));

-- +goose Down
DROP INDEX claim_files_by_control_number;
CREATE INDEX claim_files_raw_by_control_number ON claim_files USING gin (claim_file_control_numbers(contents)) WHERE raw IS NOT NULL;
DROP FUNCTION claim_file_without_words(jsonb, text[]);
DROP FUNCTION without_payer_words(jsonb);
