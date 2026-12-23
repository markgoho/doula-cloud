-- +goose Up
-- #1930 (ADR-0059): what a Staff member writes with no signal waits on their
-- device, encrypted, and has to outlive a session that times out (#1932). So
-- its key belongs to the person and stays here: a live session is given it, and
-- a signed-out device is not. The default is volatile, so every row gets its
-- own. Login deletion (ADR-0033) gives the row a new one, which leaves anything
-- still waiting on a device unreadable for good.

ALTER TABLE staff ADD COLUMN unsent_key bytea NOT NULL
    DEFAULT sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));

-- +goose Down
ALTER TABLE staff DROP COLUMN unsent_key;
