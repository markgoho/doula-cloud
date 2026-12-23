-- +goose Up
-- #4289. ADD VALUE stands alone because a value added in a transaction cannot
-- be used before it commits.
ALTER TYPE offer_state ADD VALUE IF NOT EXISTS 'available';
ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'offer_closed';

-- +goose Down
