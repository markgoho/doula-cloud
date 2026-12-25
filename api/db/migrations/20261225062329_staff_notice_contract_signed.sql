-- +goose Up
-- #4047: a Client signed a Contract, told to whoever sent it, or to each
-- Owner and Admin once that person can't open it. Its subject is the
-- contracts row.
ALTER TYPE staff_notice_kind ADD VALUE IF NOT EXISTS 'contract_signed';

-- +goose Down
