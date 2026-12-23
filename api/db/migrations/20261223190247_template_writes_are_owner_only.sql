-- +goose Up
DROP POLICY plan_templates_practice_visibility ON plan_templates;
DROP POLICY contract_templates_practice_visibility ON contract_templates;

CREATE POLICY plan_templates_select ON plan_templates
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY plan_templates_insert ON plan_templates
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY plan_templates_update ON plan_templates
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner']::practice_role[]
        )
    );
-- +goose StatementEnd

CREATE POLICY contract_templates_select ON contract_templates
    FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose StatementBegin
CREATE POLICY contract_templates_insert ON contract_templates
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY contract_templates_update ON contract_templates
    FOR UPDATE
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP POLICY contract_templates_update ON contract_templates;
DROP POLICY contract_templates_insert ON contract_templates;
DROP POLICY contract_templates_select ON contract_templates;
DROP POLICY plan_templates_update ON plan_templates;
DROP POLICY plan_templates_insert ON plan_templates;
DROP POLICY plan_templates_select ON plan_templates;

CREATE POLICY plan_templates_practice_visibility ON plan_templates
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY contract_templates_practice_visibility ON contract_templates
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
