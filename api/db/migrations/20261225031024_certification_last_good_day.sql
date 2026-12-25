-- +goose Up
-- eMedNY refuses transactions on the day a Certification Statement expires, a
-- year after its date, so it is due again the day before (#4615). The rest of
-- the view is as 20261223080454 made it.
CREATE OR REPLACE VIEW certification_statements_due WITH (security_invoker = true) AS
SELECT cs.practice_id, COALESCE(cs.membership_id, cs.practice_id) AS subject_id, pm.staff_id,
       (max(cs.signed_on) + INTERVAL '1 year')::date - 1 AS due_on
  FROM certification_statements cs
  JOIN practices p ON p.id = cs.practice_id
  LEFT JOIN practice_memberships pm ON pm.id = cs.membership_id
 WHERE cs.membership_id IS NOT NULL
    OR (cs.group_npi = p.billing_npi AND NOT EXISTS (
        SELECT 1 FROM practice_memberships own JOIN staff s ON s.id = own.staff_id
         WHERE own.practice_id = p.id AND s.npi = p.billing_npi))
 GROUP BY cs.practice_id, cs.membership_id, pm.staff_id;

-- +goose Down
CREATE OR REPLACE VIEW certification_statements_due WITH (security_invoker = true) AS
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
