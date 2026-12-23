-- +goose Up
-- #3995: who read a sealed value, when, whose record it was and which fields,
-- never the value. One row for a request, a Client and a place the values were
-- read from. staff_id is empty where DoulaCloud's own worker read them to send
-- a Claim. A row is never changed. It outlives the Client's Erasure, which it
-- is evidence about, and is deleted six years after the read (45 CFR
-- 164.316(b)(2)(i)).
CREATE TABLE sealed_reads (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    practice_id   uuid NOT NULL REFERENCES practices (id),
    client_id     uuid NOT NULL REFERENCES clients (id),
    engagement_id uuid REFERENCES engagements (id),
    claim_id      uuid REFERENCES claims (id) ON DELETE SET NULL,
    staff_id      uuid REFERENCES staff (id),
    read_at       timestamptz NOT NULL,
    source        text NOT NULL CHECK (source IN ('notes', 'payer', 'eligibility_check', 'claim_to_payer', 'held_records', 'activity', 'archive')),
    fields        text[] NOT NULL CHECK (cardinality(fields) > 0 AND fields <@ ARRAY[
        'note', 'member_id', 'sex', 'name', 'date_of_birth', 'address', 'payer_spelling',
        'payer', 'payer_dates', 'coverage_outcome', 'paper_claim', 'claim_file'])
);

CREATE INDEX sealed_reads_client_newest ON sealed_reads (client_id, read_at DESC, id DESC);
CREATE INDEX sealed_reads_practice_oldest ON sealed_reads (practice_id, read_at, id);
CREATE INDEX sealed_reads_read_at ON sealed_reads (read_at);
CREATE INDEX sealed_reads_claim ON sealed_reads (claim_id) WHERE claim_id IS NOT NULL;

-- An Activity list opens a payer's name on every page it draws, so a day of
-- scrolling is one row for a reader, a Client and a set of fields.
CREATE UNIQUE INDEX sealed_reads_activity_once_a_day
    ON sealed_reads (practice_id, staff_id, client_id, fields, ((read_at AT TIME ZONE 'UTC')::date))
 WHERE source = 'activity';

GRANT SELECT, INSERT ON sealed_reads TO app_runtime;

ALTER TABLE sealed_reads ENABLE ROW LEVEL SECURITY;

-- A reader can record only their own read.
-- +goose StatementBegin
CREATE POLICY sealed_reads_insert ON sealed_reads
    FOR INSERT
    WITH CHECK (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND staff_id IS NOT DISTINCT FROM NULLIF(current_setting('app.current_staff_id', true), '')::uuid
    );
-- +goose StatementEnd

-- +goose StatementBegin
CREATE POLICY sealed_reads_select_owner ON sealed_reads
    FOR SELECT
    USING (
        practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM practice_memberships pm
             WHERE pm.practice_id = sealed_reads.practice_id
               AND pm.staff_id = NULLIF(current_setting('app.current_staff_id', true), '')::uuid
               AND 'owner' = ANY (pm.roles)
        )
    );
-- +goose StatementEnd

-- The sweep_expired_idempotency_keys (00130) shape, and for its reasons.
-- +goose StatementBegin
CREATE FUNCTION sweep_sealed_reads(p_read_before timestamptz)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    n bigint;
BEGIN
    IF current_setting('app.notification_worker_trusted', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'records of reads are deleted only by the scheduled sweep';
    END IF;

    DELETE FROM sealed_reads WHERE read_at < p_read_before;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION sweep_sealed_reads(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sweep_sealed_reads(timestamptz) TO app_runtime;

-- +goose Down
DROP FUNCTION sweep_sealed_reads(timestamptz);
DROP TABLE sealed_reads;
