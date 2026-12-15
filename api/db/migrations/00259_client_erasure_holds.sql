-- +goose Up
-- #3479 (spec #3461, #1094, ADR-0031's amendment): Erasure holds the fields a
-- submitted Claim carried. The held name, date of birth and address are copied
-- here before the Client's own row is redacted, so every ordinary reader of the
-- Client sees an erased record and only the Owner's held-records read sees
-- these. The row says when they were held and, once an Owner finishes the
-- Erasure, when and by whom; finishing empties every held column and keeps
-- the row as the record that they were held.
--
-- The end of the hold is never stored. It is counted from the payment date on
-- the Claim and the payer's retention rule in the rates file, so a payment
-- that arrives later moves it without anyone rewriting a deadline. A Claim
-- not yet paid holds open-ended.
--
-- claims.paid_on is the date the payer paid, written by the remittance (#3475).
CREATE TABLE client_erasure_holds (
    client_id uuid PRIMARY KEY REFERENCES clients (id),
    practice_id uuid NOT NULL REFERENCES practices (id),
    held_at timestamptz NOT NULL,
    given_name text,
    family_name text,
    preferred_name text,
    date_of_birth date,
    address_line1 text,
    address_line2 text,
    address_locality text,
    address_region text,
    address_postal_code text,
    finished_at timestamptz,
    finished_by uuid REFERENCES staff (id),
    CONSTRAINT client_erasure_holds_finished_has_who_and_when CHECK ((finished_at IS NULL) = (finished_by IS NULL)),
    CONSTRAINT client_erasure_holds_finished_holds_nothing CHECK (
        finished_at IS NULL OR (
            given_name IS NULL AND family_name IS NULL AND preferred_name IS NULL AND date_of_birth IS NULL
            AND address_line1 IS NULL AND address_line2 IS NULL AND address_locality IS NULL
            AND address_region IS NULL AND address_postal_code IS NULL
        )
    )
);

GRANT SELECT, INSERT, UPDATE ON client_erasure_holds TO app_runtime;

ALTER TABLE client_erasure_holds ENABLE ROW LEVEL SECURITY;

CREATE POLICY client_erasure_holds_practice_visibility ON client_erasure_holds
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

ALTER TABLE claims ADD COLUMN paid_on date;

-- +goose Down
ALTER TABLE claims DROP COLUMN paid_on;
DROP TABLE client_erasure_holds;
