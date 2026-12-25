-- +goose Up
-- The days an Offer asks for cover, where it asks for some days and not the
-- whole birth (#4717).
ALTER TABLE engagement_offers ADD COLUMN cover_from date;
ALTER TABLE engagement_offers ADD COLUMN cover_to date;
ALTER TABLE engagement_offers ADD CONSTRAINT engagement_offers_cover_days
    CHECK ((cover_from IS NULL) = (cover_to IS NULL) AND (cover_from IS NULL OR cover_from <= cover_to));

-- +goose Down
ALTER TABLE engagement_offers DROP CONSTRAINT engagement_offers_cover_days;
ALTER TABLE engagement_offers DROP COLUMN cover_to;
ALTER TABLE engagement_offers DROP COLUMN cover_from;
