-- +goose Up
-- #3982: a Superbill can print its Contract's price and what is not paid of
-- it. include_contract_price is the choice, made while it is a draft and off
-- until someone makes it. contract_price_cents is the price as it stood at
-- issue, and is there exactly when the document prints it. What is not paid
-- is that less amount_paid_cents, so it has no column. 00201's trigger
-- compares the whole row, so both are immutable once issued.
ALTER TABLE superbills
    ADD COLUMN include_contract_price boolean NOT NULL DEFAULT false,
    ADD COLUMN contract_price_cents bigint,
    ADD CONSTRAINT superbills_contract_price_frozen_when_chosen
        CHECK ((contract_price_cents IS NOT NULL) = (include_contract_price AND status <> 'draft')),
    ADD CONSTRAINT superbills_contract_price_covers_amount_paid
        CHECK (contract_price_cents >= amount_paid_cents);

-- +goose Down
ALTER TABLE superbills
    DROP CONSTRAINT superbills_contract_price_covers_amount_paid,
    DROP CONSTRAINT superbills_contract_price_frozen_when_chosen,
    DROP COLUMN contract_price_cents,
    DROP COLUMN include_contract_price;
