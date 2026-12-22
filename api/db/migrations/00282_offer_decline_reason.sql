-- +goose Up
-- #3328: the reason a Doula may give when declining an Offer. NULL is "none
-- given". Read by an Owner and an Admin; emptied when the Client is erased.
ALTER TABLE engagement_offers
    ADD COLUMN decline_reason text,
    ADD CONSTRAINT engagement_offers_decline_reason CHECK (
        decline_reason IS NULL
        OR (state = 'declined' AND char_length(decline_reason) BETWEEN 1 AND 500)
    );

-- +goose Down
ALTER TABLE engagement_offers DROP CONSTRAINT engagement_offers_decline_reason, DROP COLUMN decline_reason;
