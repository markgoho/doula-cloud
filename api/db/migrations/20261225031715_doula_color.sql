-- +goose Up
-- #4589: the color an Owner or an Admin picked for a Doula at this
-- Practice. NULL is the automatic one, which the app works out from the
-- person's id. On the Membership and not on staff: a contractor can work for
-- two Practices, and each picks its own.
CREATE TYPE doula_color AS ENUM (
    'teal', 'blue', 'green', 'violet', 'olive', 'plum', 'sand',
    'bold-teal', 'bold-blue', 'bold-green', 'bold-violet', 'bold-olive', 'brown', 'slate'
);
ALTER TABLE practice_memberships ADD COLUMN color doula_color;

-- What a Client's read draws a Doula in: the color at the Practice the
-- Engagement belongs to, and the empty string for the automatic one, which is
-- also what somebody who has left reads as.
-- +goose StatementBegin
CREATE FUNCTION doula_color_on_engagement(doula uuid, engagement uuid) RETURNS text
    LANGUAGE sql STABLE AS $$
    SELECT COALESCE((SELECT m.color::text FROM practice_memberships m
        JOIN engagements e ON e.practice_id = m.practice_id
        WHERE e.id = engagement AND m.staff_id = doula), '')
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION doula_color_on_engagement(uuid, uuid);
ALTER TABLE practice_memberships DROP COLUMN color;
DROP TYPE doula_color;
