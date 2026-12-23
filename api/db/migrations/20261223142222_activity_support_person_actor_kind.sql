-- +goose Up
-- ADR-0083: the fifth Activity actor kind. ADD VALUE stands alone because a
-- value added in a transaction cannot be used before it commits.
ALTER TYPE activity_actor_kind ADD VALUE IF NOT EXISTS 'support_person';

-- +goose Down
