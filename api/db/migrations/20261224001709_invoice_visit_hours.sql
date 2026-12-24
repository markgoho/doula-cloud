-- +goose Up
-- #4285, ADR-0084: the Visits and minutes an Invoice was filled in from.
-- hours_cents is what those minutes came to at the Contract's own rates; the
-- Invoice's amount can differ, held to what was left to bill or changed by hand.
CREATE TYPE hours_kind AS ENUM ('any', 'daytime', 'overnight');

ALTER TABLE invoices ADD COLUMN hours_cents bigint;

CREATE TABLE invoice_visit_hours (
    invoice_id  uuid NOT NULL REFERENCES invoices (id),
    visit_id    uuid NOT NULL REFERENCES visits (id),
    practice_id uuid NOT NULL REFERENCES practices (id),
    kind        hours_kind NOT NULL,
    -- Below zero takes back minutes an earlier Invoice covered, after the
    -- Visit's length or kind of hours was corrected.
    minutes     bigint NOT NULL CHECK (minutes <> 0),
    PRIMARY KEY (invoice_id, visit_id, kind)
);

CREATE INDEX invoice_visit_hours_visit ON invoice_visit_hours (visit_id);

-- A void Invoice covers nothing, so its minutes are free again with no write
-- here. The Visits are locked before they are summed, so two Invoices raised
-- at once cannot both cover the same minutes.
-- +goose StatementBegin
CREATE FUNCTION invoice_visit_hours_bill_once() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
AS $$
BEGIN
    PERFORM 1 FROM visits v WHERE v.id IN (SELECT visit_id FROM added) ORDER BY v.id FOR NO KEY UPDATE;

    IF EXISTS (
        SELECT 1
          FROM added a
          JOIN invoices i ON i.id = a.invoice_id
          JOIN contracts c ON c.id = i.contract_id
          JOIN visits v ON v.id = a.visit_id
         WHERE i.practice_id <> a.practice_id
            OR i.hours_cents IS NULL
            OR c.hourly_cents IS NULL
            OR v.engagement_id <> c.engagement_id
            OR (a.kind = 'any') <> (c.overnight_hourly_cents IS NULL)
    ) THEN
        RAISE EXCEPTION 'an Invoice covers hours of Visits on its own Contract, sold by the hour';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM visits v
          JOIN invoice_visit_hours h ON h.visit_id = v.id
          JOIN invoices i ON i.id = h.invoice_id AND i.status <> 'void'
         WHERE v.id IN (SELECT visit_id FROM added WHERE minutes > 0)
         GROUP BY v.id
        HAVING sum(h.minutes) > COALESCE(v.duration_minutes, 0)
    ) THEN
        RAISE EXCEPTION 'a Visit''s hours are billed once';
    END IF;
    RETURN NULL;
END
$$;
-- +goose StatementEnd

CREATE TRIGGER invoice_visit_hours_bill_once AFTER INSERT ON invoice_visit_hours
    REFERENCING NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION invoice_visit_hours_bill_once();

GRANT SELECT, INSERT ON invoice_visit_hours TO app_runtime;

ALTER TABLE invoice_visit_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY invoice_visit_hours_practice_reads ON invoice_visit_hours FOR SELECT
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
CREATE POLICY invoice_visit_hours_practice_adds ON invoice_visit_hours FOR INSERT
    WITH CHECK (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);

-- +goose Down
DROP TABLE invoice_visit_hours;
DROP FUNCTION invoice_visit_hours_bill_once();
ALTER TABLE invoices DROP COLUMN hours_cents;
DROP TYPE hours_kind;
