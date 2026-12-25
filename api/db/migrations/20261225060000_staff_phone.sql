-- +goose Up
-- #2937: a Staff member's own phone number, in E.164. On staff and not on
-- the Membership: it is one number about one person, at every Practice they
-- work at.
ALTER TABLE staff ADD COLUMN phone text CHECK (phone ~ '^\+[0-9]{8,15}$');

-- +goose Down
ALTER TABLE staff DROP COLUMN phone;
