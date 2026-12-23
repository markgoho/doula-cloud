-- +goose Up
-- #4002: the rendering Doula's name as the Claim was frozen with it, beside
-- rendering_npi. Deleting a login (ADR-0033) replaces the name on the staff
-- row, and a Claim still queued, or its withdrawal, must reach the payer
-- under the name that goes with the NPI. superbill_lines.staff_name (00199)
-- keeps the same fact for the same reason (ADR-0075).
ALTER TABLE claim_lines ADD COLUMN rendering_name text;

-- +goose Down
ALTER TABLE claim_lines DROP COLUMN rendering_name;
