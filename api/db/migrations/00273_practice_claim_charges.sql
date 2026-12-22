-- +goose Up
-- A Practice's customary charge for each service a Claim bills (#3705), kept
-- apart from the amount the rates file expects a payer to pay. The code alone
-- does not name a service: another modifier, or another unit, makes another
-- service of the same code. No row is "no charge set", which blocks a Claim.
CREATE TABLE practice_claim_charges (
    practice_id uuid NOT NULL REFERENCES practices (id),
    procedure_code text NOT NULL,
    modifiers text NOT NULL DEFAULT '',
    unit text NOT NULL,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    PRIMARY KEY (practice_id, procedure_code, modifiers, unit)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON practice_claim_charges TO app_runtime;

ALTER TABLE practice_claim_charges ENABLE ROW LEVEL SECURITY;

CREATE POLICY practice_claim_charges_practice_visibility ON practice_claim_charges
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- What the line was filed at, written when its version freezes.
ALTER TABLE claim_lines ADD COLUMN charge_cents integer CHECK (charge_cents > 0);

-- +goose Down
ALTER TABLE claim_lines DROP COLUMN charge_cents;
DROP TABLE practice_claim_charges;
