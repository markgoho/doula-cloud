-- +goose Up
-- #3491 (#3479, #1094, ADR-0031): the file a payer returned, as received, holds
-- the Client's name and member ID, so it follows the Erasure hold.
-- raw_erased_at says when it was emptied; the Activity entry of that act says
-- who. contents, the codes, amounts and claim numbers DoulaCloud read from it,
-- stays with the Claim. A file no Practice kept whole (raw null on arrival)
-- has no date.
ALTER TABLE claim_files ADD COLUMN raw_erased_at timestamptz;

ALTER TABLE claim_files ADD CONSTRAINT claim_files_erased_holds_no_raw CHECK (raw_erased_at IS NULL OR raw IS NULL);

-- The patient control numbers a returned file names, as claim_versions spells
-- them. A remittance names many; an acknowledgment and a status check one.
-- +goose StatementBegin
CREATE FUNCTION claim_file_control_numbers(contents jsonb) RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT COALESCE(array_agg(upper(btrim(n #>> '{}'))), '{}')
      FROM (SELECT contents -> 'patientControlNumber' AS n
            UNION ALL SELECT contents -> 'PatientControlNumber'
            UNION ALL SELECT jsonb_path_query(contents, 'lax $.Claims[*].PatientControlNumber')) named
     WHERE n IS NOT NULL
$$;
-- +goose StatementEnd

CREATE INDEX claim_files_raw_by_control_number ON claim_files USING gin (claim_file_control_numbers(contents)) WHERE raw IS NOT NULL;

-- +goose Down
DROP INDEX claim_files_raw_by_control_number;
DROP FUNCTION claim_file_control_numbers(jsonb);
ALTER TABLE claim_files DROP CONSTRAINT claim_files_erased_holds_no_raw;
ALTER TABLE claim_files DROP COLUMN raw_erased_at;
