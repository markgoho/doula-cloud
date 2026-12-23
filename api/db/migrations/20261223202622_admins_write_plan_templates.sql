-- +goose Up
DROP POLICY plan_templates_update ON plan_templates;
DROP POLICY plan_templates_insert ON plan_templates;

-- +goose StatementBegin
CREATE POLICY plan_templates_insert ON plan_templates
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
            WHERE pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
              AND pm.practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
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
              AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP POLICY plan_templates_update ON plan_templates;
DROP POLICY plan_templates_insert ON plan_templates;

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
