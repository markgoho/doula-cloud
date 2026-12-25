-- +goose Up
-- #388: the state on the billing address of a Credit purchase, so sales
-- can be counted by state. A second state's sales tax starts at a number
-- of sales or an amount, Stripe's own monitor may not count a line
-- labeled nontaxable, and nothing else here said where a sale was made.
-- NULL on a purchase made before this column, or billed outside the
-- United States.
ALTER TABLE credit_ledger ADD COLUMN billing_state text
    CONSTRAINT credit_ledger_billing_state CHECK (billing_state IS NULL OR (origin = 'purchase' AND billing_state ~ '^[A-Z]{2}$'));

-- One row a state: how many purchases, and what they came to before tax,
-- in the year from p_year_start and in the one before it. A purchase
-- counts once whatever its size, as Ohio counts it (ORC 5741.01(I)(2)(h)),
-- and a refund takes nothing off. A Practice for testing buys nothing.
-- +goose StatementBegin
CREATE FUNCTION ops_sales_by_state(p_last_year_start timestamptz, p_year_start timestamptz, p_year_end timestamptz)
RETURNS TABLE (state text, sales integer, amount_cents bigint, last_year_sales integer, last_year_amount_cents bigint)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT c.billing_state,
           (count(*) FILTER (WHERE c.created_at >= p_year_start))::integer,
           COALESCE(sum(c.quantity::bigint * c.unit_price_cents) FILTER (WHERE c.created_at >= p_year_start), 0)::bigint,
           (count(*) FILTER (WHERE c.created_at < p_year_start))::integer,
           COALESCE(sum(c.quantity::bigint * c.unit_price_cents) FILTER (WHERE c.created_at < p_year_start), 0)::bigint
      FROM credit_ledger c
      JOIN practices p ON p.id = c.practice_id
     WHERE c.origin = 'purchase' AND NOT p.for_testing
       AND c.created_at >= p_last_year_start AND c.created_at < p_year_end
     GROUP BY c.billing_state
     ORDER BY 2 DESC, 3 DESC, 1
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION ops_sales_by_state(timestamptz, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_sales_by_state(timestamptz, timestamptz, timestamptz) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_sales_by_state(timestamptz, timestamptz, timestamptz);
ALTER TABLE credit_ledger DROP COLUMN billing_state;
