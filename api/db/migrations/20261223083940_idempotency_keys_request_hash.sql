-- +goose Up
-- #4179: a key is bound to the request that first carried it. request_hash is
-- the SHA-256 of that request's method, path, query and body. The empty
-- default is what a row stored before this holds, and what the running
-- service's INSERT, which names no such column, writes until the new one is
-- deployed. It equals no request's hash, so such a row is refused, never
-- replayed, until its 48 hours pass.
ALTER TABLE idempotency_keys ADD COLUMN request_hash bytea NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE idempotency_keys DROP COLUMN request_hash;
