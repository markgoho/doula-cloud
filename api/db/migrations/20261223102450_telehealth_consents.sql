-- +goose Up
-- #4071: a Client's consent to telehealth, as a Staff member noted it. New York
-- Medicaid asks for it in the Client's record before or during the first Visit
-- by video or phone, and takes spoken consent. A row is never changed. The
-- newest one stands, and Erasure keeps every one with the record of care.
CREATE TABLE telehealth_consents (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    client_id   uuid NOT NULL REFERENCES clients (id),
    agreed_on   date NOT NULL,
    given       text NOT NULL CHECK (given IN ('spoken', 'written')),
    recorded_by uuid NOT NULL REFERENCES staff (id),
    recorded_at timestamptz NOT NULL
);

CREATE INDEX telehealth_consents_newest ON telehealth_consents (client_id, recorded_at DESC, id DESC);

GRANT SELECT, INSERT, UPDATE (client_id) ON telehealth_consents TO app_runtime;

ALTER TABLE telehealth_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY telehealth_consents_select ON telehealth_consents
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

CREATE POLICY telehealth_consents_insert ON telehealth_consents
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND recorded_by = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
        AND client_notes_reach(client_id)
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = telehealth_consents.client_id AND c.standing = 'live')
    );

-- The merge's move (ADR-0040), as client_notes_merge_move.
CREATE POLICY telehealth_consents_merge_move ON telehealth_consents
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = telehealth_consents.client_id AND c.merged_into IS NOT NULL)
    )
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM clients c WHERE c.id = telehealth_consents.client_id AND c.standing = 'live')
    );

-- +goose Down
DROP TABLE telehealth_consents;
