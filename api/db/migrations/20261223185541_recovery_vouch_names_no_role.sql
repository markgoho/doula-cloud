-- +goose Up
-- Since #4250 an Admin vouches for a person who is not an Owner, so neither
-- the vouch's column nor the auth event's reason may say Owner (#4290).
-- The enum value and the columns keep their identity: the checks and the
-- index that name them follow.
ALTER TYPE staff_auth_event_reason RENAME VALUE 'owner_vouched' TO 'vouched';
ALTER TABLE staff_mfa_recovery_vouches RENAME COLUMN owner_staff_id TO vouched_by_staff_id;
ALTER TABLE staff_mfa_recovery_vouches
    RENAME CONSTRAINT staff_mfa_recovery_vouches_owner_staff_id_fkey TO staff_mfa_recovery_vouches_vouched_by_staff_id_fkey;

-- +goose Down
ALTER TABLE staff_mfa_recovery_vouches
    RENAME CONSTRAINT staff_mfa_recovery_vouches_vouched_by_staff_id_fkey TO staff_mfa_recovery_vouches_owner_staff_id_fkey;
ALTER TABLE staff_mfa_recovery_vouches RENAME COLUMN vouched_by_staff_id TO owner_staff_id;
ALTER TYPE staff_auth_event_reason RENAME VALUE 'vouched' TO 'owner_vouched';
