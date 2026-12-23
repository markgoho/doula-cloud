-- +goose Up
-- Every Certification Statement a Practice has on file (#3999, #4000): a
-- doula's on the Membership, or a group's own by the NPI it was signed for.
-- Earlier dates stay, because New York also asks that a statement covered the
-- day of care. Who recorded or removed one is the Activity entry.
CREATE TABLE certification_statements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id uuid NOT NULL REFERENCES practices (id),
    membership_id uuid REFERENCES practice_memberships (id) ON DELETE CASCADE,
    group_npi text,
    signed_on date NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((membership_id IS NULL) <> (group_npi IS NULL)),
    UNIQUE NULLS NOT DISTINCT (practice_id, membership_id, group_npi, signed_on)
);

GRANT SELECT, INSERT, DELETE ON certification_statements TO app_runtime;

ALTER TABLE certification_statements ENABLE ROW LEVEL SECURITY;

CREATE POLICY certification_statements_practice_visibility ON certification_statements
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

CREATE POLICY certification_statements_notification_worker ON certification_statements
    FOR SELECT
    USING (current_setting('app.notification_worker_trusted', true) = 'true');

INSERT INTO certification_statements (practice_id, membership_id, signed_on)
SELECT practice_id, id, certification_statement_signed_on
  FROM practice_memberships
 WHERE certification_statement_signed_on IS NOT NULL;

ALTER TABLE practice_memberships DROP COLUMN certification_statement_signed_on;

-- When each is due again: a year after the newest. A group's counts only while
-- the Practice bills under the NPI it was signed for and that NPI is nobody's
-- own. subject_id is the Membership, or the Practice for a group.
CREATE VIEW certification_statements_due WITH (security_invoker = true) AS
SELECT cs.practice_id, COALESCE(cs.membership_id, cs.practice_id) AS subject_id, pm.staff_id,
       (max(cs.signed_on) + INTERVAL '1 year')::date AS due_on
  FROM certification_statements cs
  JOIN practices p ON p.id = cs.practice_id
  LEFT JOIN practice_memberships pm ON pm.id = cs.membership_id
 WHERE cs.membership_id IS NOT NULL
    OR (cs.group_npi = p.billing_npi AND NOT EXISTS (
        SELECT 1 FROM practice_memberships own JOIN staff s ON s.id = own.staff_id
         WHERE own.practice_id = p.id AND s.npi = p.billing_npi))
 GROUP BY cs.practice_id, cs.membership_id, pm.staff_id;

GRANT SELECT ON certification_statements_due TO app_runtime;

-- +goose Down
DROP VIEW certification_statements_due;

ALTER TABLE practice_memberships ADD COLUMN certification_statement_signed_on date;

UPDATE practice_memberships pm
   SET certification_statement_signed_on = (SELECT max(signed_on) FROM certification_statements WHERE membership_id = pm.id);

DROP TABLE certification_statements;
