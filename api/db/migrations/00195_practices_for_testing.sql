-- +goose Up
-- #3351: a Practice made in production to prove something, not to run a
-- business, never reaches doula.cloud. scripts/sync-practice-pages.ts
-- leaves it out of both the Practice pages and the request links, so it
-- is not built, not served and not in the sitemap.
--
-- bounce-loop-proof-743 was made for #743's bounce-loop proof, and its
-- request page reached the live sitemap on 2026-12-13. On a database
-- without it, the update changes nothing.

ALTER TABLE practices ADD COLUMN for_testing boolean NOT NULL DEFAULT false;

UPDATE practices SET for_testing = true WHERE slug = 'bounce-loop-proof-743';

-- +goose Down
ALTER TABLE practices DROP COLUMN for_testing;
