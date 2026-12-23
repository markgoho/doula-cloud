-- +goose Up
-- #4051: a notice about several Visits put on one Doula at once names all of
-- them, so the worker can send it about the soonest that is still theirs and
-- still to come. NULL on every other notice.
ALTER TABLE staff_notice_outbox ADD COLUMN visit_ids uuid[];

-- The list a Client and a Doula keep for the next Visit (#3934). An open item
-- names no Visit: it is on whichever Visit is next when the list is read, so
-- no job moves it and none is stranded when a Visit is moved, canceled or
-- added sooner. An item marked done names the Visit it was done for and stays
-- there. added_by_staff_id is NULL for an item the Client added.
CREATE TABLE visit_list_items (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id       uuid NOT NULL REFERENCES practices (id),
    engagement_id     uuid NOT NULL REFERENCES engagements (id),
    body              text NOT NULL,
    added_at          timestamptz NOT NULL,
    added_by_staff_id uuid REFERENCES staff (id),
    changed_at        timestamptz,
    done_at           timestamptz,
    done_by_staff_id  uuid REFERENCES staff (id),
    done_visit_id     uuid REFERENCES visits (id),
    CONSTRAINT visit_list_items_body_length CHECK (char_length(body) BETWEEN 1 AND 200),
    CONSTRAINT visit_list_items_done_shape CHECK (
        (done_at IS NULL) = (done_by_staff_id IS NULL) AND (done_at IS NULL) = (done_visit_id IS NULL))
);

CREATE INDEX visit_list_items_by_engagement ON visit_list_items (engagement_id, added_at, id);

-- DELETE because removing an item, and erasing the Client, take the words with it.
GRANT SELECT, INSERT, UPDATE, DELETE ON visit_list_items TO app_runtime;

ALTER TABLE visit_list_items ENABLE ROW LEVEL SECURITY;

-- +goose StatementBegin
CREATE POLICY visit_list_items_practice_visibility ON visit_list_items
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- The Client reads every item on their own Engagement, and writes only the
-- ones they added, while they are open.
CREATE POLICY visit_list_items_client_read ON visit_list_items
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = visit_list_items.engagement_id
               AND e.practice_id = visit_list_items.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY visit_list_items_client_add ON visit_list_items
    FOR INSERT
    WITH CHECK (
        added_by_staff_id IS NULL AND done_at IS NULL
        AND EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = visit_list_items.engagement_id
               AND e.practice_id = visit_list_items.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY visit_list_items_client_change ON visit_list_items
    FOR UPDATE
    USING (
        added_by_staff_id IS NULL AND done_at IS NULL
        AND EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = visit_list_items.engagement_id
               AND e.practice_id = visit_list_items.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );

CREATE POLICY visit_list_items_client_remove ON visit_list_items
    FOR DELETE
    USING (
        added_by_staff_id IS NULL AND done_at IS NULL
        AND EXISTS (
            SELECT 1 FROM engagements e
             WHERE e.id = visit_list_items.engagement_id
               AND e.practice_id = visit_list_items.practice_id
               AND e.client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
        )
    );
-- +goose StatementEnd

-- +goose Down
DROP TABLE visit_list_items;

ALTER TABLE staff_notice_outbox DROP COLUMN visit_ids;
