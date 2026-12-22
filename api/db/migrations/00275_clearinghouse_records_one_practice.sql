-- +goose Up
-- #3859: a provider record and an enrollment at the clearinghouse belong to
-- one Practice.
ALTER TABLE clearinghouse_providers ADD CONSTRAINT clearinghouse_providers_provider_id_key UNIQUE (provider_id);
DROP INDEX payer_enrollments_enrollment_id;
CREATE UNIQUE INDEX payer_enrollments_enrollment_id ON payer_enrollments (enrollment_id) WHERE enrollment_id IS NOT NULL;

-- +goose Down
DROP INDEX payer_enrollments_enrollment_id;
CREATE INDEX payer_enrollments_enrollment_id ON payer_enrollments (enrollment_id) WHERE enrollment_id IS NOT NULL;
ALTER TABLE clearinghouse_providers DROP CONSTRAINT clearinghouse_providers_provider_id_key;
