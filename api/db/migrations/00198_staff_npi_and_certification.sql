-- +goose Up
-- #3389: a Staff member enters their own NPI and certification on their
-- Account. Both are facts about the person, so they live on the staff row
-- and follow the person to every Practice they belong to. Both are
-- optional. The NPI check digit is validated by the API, not here, so the
-- columns hold exactly what the API accepted. Login deletion (ADR-0033)
-- sets both back to NULL in the same UPDATE that redacts the name.

ALTER TABLE staff ADD COLUMN npi text;
ALTER TABLE staff ADD COLUMN certification text;

-- +goose Down
ALTER TABLE staff DROP COLUMN certification;
ALTER TABLE staff DROP COLUMN npi;
