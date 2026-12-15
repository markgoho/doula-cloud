-- +goose Up
-- The date a doula signed New York's annual notarized Certification
-- Statement (#3468, spec #3461), on her Membership. The renewal is derived
-- one year on and never stored. Who recorded it and when is the Activity
-- entry.
ALTER TABLE practice_memberships ADD COLUMN certification_statement_signed_on date;

-- +goose Down
ALTER TABLE practice_memberships DROP COLUMN certification_statement_signed_on;
