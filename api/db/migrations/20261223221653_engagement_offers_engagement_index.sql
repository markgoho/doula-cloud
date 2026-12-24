-- +goose Up
-- #4413: "No Doula" reads each Engagement's closed Offers for what left it so,
-- and no index held them: both on engagement_id are partial on the open states.
CREATE INDEX engagement_offers_engagement_idx ON engagement_offers (engagement_id);

-- +goose Down
DROP INDEX engagement_offers_engagement_idx;
