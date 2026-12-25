-- +goose Up

-- Which Stripe account a Practice is on, by its for_testing mark, and whether
-- it holds an account or a Customer there (#4710). ops refunds a Credit on that
-- account, and refuses to change the mark while there is something on it. A
-- deleted Practice is answered too: its refund is refused for its own reason.
-- +goose StatementBegin
CREATE FUNCTION ops_practice_stripe(p_practice_id uuid) RETURNS TABLE (for_testing boolean, on_stripe boolean)
    LANGUAGE sql SECURITY DEFINER STABLE
    SET search_path = public, pg_temp
AS $$
    SELECT p.for_testing, p.stripe_connect_account_id IS NOT NULL OR p.stripe_customer_id IS NOT NULL
      FROM practices p
     WHERE p.id = p_practice_id
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION ops_practice_stripe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops_practice_stripe(uuid) TO ops_runtime;

-- +goose Down
DROP FUNCTION ops_practice_stripe(uuid);
