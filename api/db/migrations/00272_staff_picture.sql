-- +goose Up
-- #3671: a Staff member adds a picture of themselves on their Account. It is
-- a fact about the person, so it lives on the staff row and follows them to
-- every Practice they belong to, like the name and the NPI.
--
-- picture_version is NULL while there is no picture. Otherwise it is a random
-- id minted for each stored picture, and it is three things at once: the name
-- of the object (staff-pictures/<staff id>/<version>.jpg), the version in the
-- picture's address, so a changed picture is a new address and an old one can
-- be cached for good, and the token a Client is given in place of a staff id.
-- A replacement writes the new object, commits, then deletes the old one.
--
-- Login deletion (ADR-0033) sets it back to NULL in the same UPDATE that
-- redacts the name, and deletes the object.

ALTER TABLE staff ADD COLUMN picture_version uuid;

-- +goose Down
ALTER TABLE staff DROP COLUMN picture_version;
