-- +goose Up
-- The build that writes a request page reads which Practices have the
-- link on (#3178, ADR-0070), as site_builder, the read-only role 00046
-- made for the Practice pages. It reads practice_request_links and
-- nothing more: the slug and the name come from practices, which the role
-- already reads, and whether a hosted page exists from practice_websites.
-- ---------------------------------------------------------------------

GRANT SELECT ON practice_request_links TO site_builder;

CREATE POLICY practice_request_links_site_builder ON practice_request_links
    FOR SELECT TO site_builder USING (true);

-- +goose Down
DROP POLICY practice_request_links_site_builder ON practice_request_links;
REVOKE SELECT ON practice_request_links FROM site_builder;
