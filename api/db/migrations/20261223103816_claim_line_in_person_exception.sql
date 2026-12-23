-- +goose Up
-- #4018: the circumstance that let a service the payer wants in person be
-- given by video or phone, as an id in the payer's list in rates.json, with
-- who stated it and when.
ALTER TABLE claim_lines
    ADD COLUMN in_person_exception text,
    ADD COLUMN exception_stated_by uuid REFERENCES staff (id),
    ADD COLUMN exception_stated_at timestamptz,
    ADD CONSTRAINT claim_lines_exception_has_who_and_when CHECK (
        (in_person_exception IS NULL) = (exception_stated_by IS NULL) AND (in_person_exception IS NULL) = (exception_stated_at IS NULL));

-- +goose Down
ALTER TABLE claim_lines
    DROP CONSTRAINT claim_lines_exception_has_who_and_when,
    DROP COLUMN exception_stated_at,
    DROP COLUMN exception_stated_by,
    DROP COLUMN in_person_exception;
