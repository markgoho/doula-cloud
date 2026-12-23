-- +goose Up
CREATE TABLE on_call_stretches (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id   uuid NOT NULL REFERENCES practices (id),
    attachment_id uuid NOT NULL REFERENCES engagement_attachments (id),
    first_day     date,
    last_day      date,
    CONSTRAINT on_call_stretches_has_a_day CHECK (first_day IS NOT NULL OR last_day IS NOT NULL),
    CONSTRAINT on_call_stretches_order CHECK (first_day <= last_day),
    CONSTRAINT on_call_stretches_never_overlap EXCLUDE USING gist (
        attachment_id WITH =,
        daterange(first_day, last_day, '[]') WITH &&
    )
);

INSERT INTO on_call_stretches (practice_id, attachment_id, first_day, last_day)
SELECT e.practice_id, ea.id, ea.on_call_from, ea.on_call_to
  FROM engagement_attachments ea
  JOIN engagements e ON e.id = ea.engagement_id
 WHERE ea.on_call_from IS NOT NULL OR ea.on_call_to IS NOT NULL;

ALTER TABLE engagement_attachments DROP CONSTRAINT engagement_attachments_on_call_order;
ALTER TABLE engagement_attachments DROP COLUMN on_call_from;
ALTER TABLE engagement_attachments DROP COLUMN on_call_to;

GRANT SELECT, INSERT, DELETE ON on_call_stretches TO app_runtime;

ALTER TABLE on_call_stretches ENABLE ROW LEVEL SECURITY;

CREATE POLICY on_call_stretches_practice_visibility ON on_call_stretches
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid)
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM engagement_attachments ea
              JOIN engagements e ON e.id = ea.engagement_id
             WHERE ea.id = on_call_stretches.attachment_id
               AND e.practice_id = on_call_stretches.practice_id
        )
    );

-- +goose Down
ALTER TABLE engagement_attachments ADD COLUMN on_call_from date;
ALTER TABLE engagement_attachments ADD COLUMN on_call_to date;
ALTER TABLE engagement_attachments ADD CONSTRAINT engagement_attachments_on_call_order
    CHECK (on_call_from IS NULL OR on_call_to IS NULL OR on_call_from <= on_call_to);
DROP TABLE on_call_stretches;
