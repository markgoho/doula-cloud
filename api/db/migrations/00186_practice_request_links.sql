-- +goose Up
-- Whether a Practice's request link is on, and whether its page is there
-- (#3174, ADR-0070). The link is off until an Owner turns it on, so a
-- Practice that never has has no row: absence is "off".
--
-- The liveness columns are 00049's, for the same reason and with the same
-- states: a page nothing has confirmed reads as pending, and only a probe
-- that fetched doula.cloud/p/<slug>/request says live.
-- ---------------------------------------------------------------------

CREATE TABLE practice_request_links (
    practice_id uuid PRIMARY KEY REFERENCES practices (id),
    enabled boolean NOT NULL,
    page_state practice_page_state,
    page_checked_at timestamptz,
    page_check_detail text,

    -- A page exists to be in a state only while the link is on, and a
    -- probe result is about that page and no other.
    CONSTRAINT practice_request_links_state_matches_enabled
        CHECK (enabled = (page_state IS NOT NULL)),
    CONSTRAINT practice_request_links_check_needs_state
        CHECK (page_state IS NOT NULL OR (page_checked_at IS NULL AND page_check_detail IS NULL))
);

COMMENT ON TABLE practice_request_links IS
    'Whether a Practice has turned its request link on (doula.cloud/p/<slug>/request) and whether the page has been confirmed to resolve. No row means off. Who turned it on or off, and when, is the activity row.';
COMMENT ON COLUMN practice_request_links.page_state IS
    'pending, live or failed while the link is on; NULL while it is off. A Practice in its deletion window reads as off whatever enabled holds (practices.standing).';

-- No DELETE grant: turning it off is an UPDATE, as practice_websites'.
GRANT SELECT, INSERT, UPDATE ON practice_request_links TO app_runtime;

ALTER TABLE practice_request_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY practice_request_links_practice_visibility ON practice_request_links
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The page probe reads every enabled row and writes back what it found,
-- through the same door 00049 opened for practice_websites.
-- +goose StatementBegin
CREATE POLICY practice_request_links_site_worker ON practice_request_links
    FOR SELECT
    USING (current_setting('app.site_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY practice_request_links_site_worker_update ON practice_request_links
    FOR UPDATE
    USING (current_setting('app.site_worker_trusted', true) = 'true')
    WITH CHECK (current_setting('app.site_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose Down
DROP TABLE practice_request_links;
