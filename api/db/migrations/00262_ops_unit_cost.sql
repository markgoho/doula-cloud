-- +goose Up
-- #3533, #3530, #3531: the Unit cost screen in ops. It reads what the
-- month's Engagements were and what they brought in, and it holds the
-- cost lines an operator enters from an invoice.

-- Credits spent in a month by Practices not for testing, how many of them
-- drew a granted Credit, and the price of the lots they drew, which is
-- what each Engagement brought in. A refund row also names a lot, so the
-- origin is held to consumption.
-- +goose StatementBegin
CREATE FUNCTION ops_unit_cost_credits(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (credits_spent integer, granted_spent integer, revenue_cents bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT count(*)::integer,
           (count(*) FILTER (WHERE lot.origin IN ('signup_bonus', 'founding_grant')))::integer,
           COALESCE(sum(lot.unit_price_cents), 0)::bigint
      FROM credit_ledger c
      JOIN credit_ledger lot ON lot.id = c.drawn_lot_id
      JOIN practices p ON p.id = c.practice_id
     WHERE c.origin = 'consumption'
       AND c.created_at >= p_start AND c.created_at < p_end
       AND NOT p.for_testing
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_unit_cost_credits(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_unit_cost_credits(timestamptz, timestamptz) TO ops_runtime;

-- One row per entering of a vendor's cost for a month. A correction is a
-- new row, and the latest row for a month and vendor is the figure, so
-- who entered a figure and what it said before always has an answer.
-- There is no Practice in it, so ops_runtime holds the grant directly, as
-- it does on operator_acts.
CREATE TABLE operator_cost_lines (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    month date NOT NULL CHECK (month = date_trunc('month', month)::date),
    vendor text NOT NULL CHECK (vendor = btrim(vendor) AND char_length(vendor) BETWEEN 1 AND 80),
    kind text NOT NULL CHECK (kind IN ('platform', 'overhead')),
    amount_cents integer NOT NULL CHECK (amount_cents >= 0),
    note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
    operator_act_id uuid NOT NULL REFERENCES operator_acts (id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX operator_cost_lines_month_vendor_idx ON operator_cost_lines (month, lower(vendor), id DESC);

GRANT SELECT, INSERT ON operator_cost_lines TO ops_runtime;

-- +goose StatementBegin
CREATE FUNCTION operator_cost_lines_refuse_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'operator_cost_lines is append-only: % is refused', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END
$$;
-- +goose StatementEnd

CREATE TRIGGER operator_cost_lines_refuse_update_delete
    BEFORE UPDATE OR DELETE ON operator_cost_lines
    FOR EACH ROW EXECUTE FUNCTION operator_cost_lines_refuse_change();

CREATE TRIGGER operator_cost_lines_refuse_truncate
    BEFORE TRUNCATE ON operator_cost_lines
    FOR EACH STATEMENT EXECUTE FUNCTION operator_cost_lines_refuse_change();

ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested', 'cost_line_recorded'));

-- +goose Down
ALTER TABLE operator_acts DROP CONSTRAINT operator_acts_action_check;
ALTER TABLE operator_acts ADD CONSTRAINT operator_acts_action_check
    CHECK (action IN ('sign_in', 'sign_out', 'step_up_refused', 'refund', 'founding_grant', 'second_factor_cleared', 'owner_contact_read', 'feedback_read', 'signup_address_added', 'signup_gate_opened', 'legal_version_published', 'staff_lookup', 'practice_marked_for_testing', 'practice_unmarked_for_testing', 'practice_deletion_requested')) NOT VALID;

DROP TABLE operator_cost_lines;
DROP FUNCTION operator_cost_lines_refuse_change();
DROP FUNCTION ops_unit_cost_credits(timestamptz, timestamptz);
