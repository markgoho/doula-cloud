-- +goose Up
-- The two Client-tier policies of 00208 were plain EXISTS subqueries. Row
-- security inlines a policy's subquery, and the policies of every table it
-- names, into every query that reads the table, whoever is asking: one read
-- of payments grew 52 subplans, and the Practice's Invoice list, which reads
-- payments three times a row, grew 296. Postgres spent about 110 ms planning
-- it on a fast machine with no rows, and 5 to 16 seconds in production when
-- the Invoices screen asked for its four groups at once.
--
-- A SECURITY DEFINER function is opaque to the rewriter, which is 00111's
-- answer to the same cost; its comment holds the reasoning for the guard
-- staying in the policy. It runs as the tables' owner and
-- so past their policies: the Contract status test that
-- contracts_client_visibility (00017) applied inside the subquery is
-- therefore written out here.
-- +goose StatementBegin
CREATE FUNCTION client_portal_sees_contract(target_contract_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
    AS $$
        SELECT EXISTS (
            SELECT 1 FROM contracts c
            JOIN engagements e ON e.id = c.engagement_id
            WHERE c.id = target_contract_id
              AND c.status IN ('sent', 'signed', 'voided')
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    $$;

CREATE FUNCTION client_portal_sees_invoice(target_invoice_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
    AS $$
        SELECT EXISTS (
            SELECT 1 FROM invoices i
            JOIN contracts c ON c.id = i.contract_id
            JOIN engagements e ON e.id = c.engagement_id
            WHERE i.id = target_invoice_id
              AND c.status IN ('sent', 'signed', 'voided')
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    $$;
-- +goose StatementEnd

-- Executable only by the role that reads the two tables under these
-- policies, as 00143 did for client_portal_sees_staff.
REVOKE EXECUTE ON FUNCTION client_portal_sees_contract(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION client_portal_sees_invoice(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION client_portal_sees_contract(uuid) TO app_runtime;
GRANT EXECUTE ON FUNCTION client_portal_sees_invoice(uuid) TO app_runtime;

DROP POLICY payments_client_visibility ON payments;
DROP POLICY invoices_client_visibility ON invoices;

CREATE POLICY invoices_client_visibility ON invoices
    FOR SELECT
    USING (
        NULLIF(current_setting('app.current_client_id', true), '') IS NOT NULL
        AND client_portal_sees_contract(invoices.contract_id)
    );

CREATE POLICY payments_client_visibility ON payments
    FOR SELECT
    USING (
        NULLIF(current_setting('app.current_client_id', true), '') IS NOT NULL
        AND client_portal_sees_invoice(payments.invoice_id)
    );

-- +goose Down
DROP POLICY payments_client_visibility ON payments;
DROP POLICY invoices_client_visibility ON invoices;

CREATE POLICY invoices_client_visibility ON invoices
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM contracts c
            JOIN engagements e ON e.id = c.engagement_id
            WHERE c.id = invoices.contract_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY payments_client_visibility ON payments
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM invoices i
            JOIN contracts c ON c.id = i.contract_id
            JOIN engagements e ON e.id = c.engagement_id
            WHERE i.id = payments.invoice_id
              AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

DROP FUNCTION client_portal_sees_invoice(uuid);
DROP FUNCTION client_portal_sees_contract(uuid);
