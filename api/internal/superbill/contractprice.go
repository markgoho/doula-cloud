package superbill

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/payments"
)

// DetailContractPrice is the key a refusal to print the Contract's price
// carries, and the request's own name for the choice.
const DetailContractPrice = "includeContractPrice"

// The refusals of a Superbill that would print the Contract's price.
const (
	MsgNoContractPrice       = "There is no signed Contract, so its price cannot be included."
	MsgMedicaidContractPrice = "Medicaid pays for this Client's care, so the Contract's price cannot be included."
	MsgPaidElsewhere         = "Some of the Payments are not for this Contract, so its price cannot be included."
	MsgPaidPastPrice         = "More has been paid than the Contract's price, so the price cannot be included."
)

// ContractPrice is the signed Contract's price and the part of it that has
// not been paid.
type ContractPrice struct {
	PriceCents   int64 `json:"priceCents"`
	NotPaidCents int64 `json:"notPaidCents"`
}

func newContractPrice(priceCents, paidCents int64) *ContractPrice {
	return &ContractPrice{PriceCents: priceCents, NotPaidCents: priceCents - paidCents}
}

// contractPrice is what a Superbill issued now could print about the
// Engagement's signed Contract, or the refusal in words. The document's total
// paid covers the whole Engagement, so a price is only printed when all of
// that total was paid on this one Contract: the unpaid part is then the price
// less a figure the page already shows.
func contractPrice(ctx context.Context, tx *sql.Tx, engagementID string, paidCents int64) (price *ContractPrice, refusal string, err error) {
	var priceCents, paidElsewhere int64
	err = tx.QueryRowContext(ctx,
		`SELECT c.amount_cents,
		        (SELECT COALESCE(SUM(p.amount_cents), 0)::bigint
		           FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN contracts other ON other.id = i.contract_id
		          WHERE other.engagement_id = c.engagement_id AND other.id <> c.id)
		   FROM contracts c
		  WHERE c.engagement_id = $1 AND c.status = 'signed'`, engagementID).Scan(&priceCents, &paidElsewhere)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, MsgNoContractPrice, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, "", wrap(err)
	}
	medicaid, err := payments.HasMedicaidPayer(ctx, tx, engagementID)
	switch {
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, "", wrap(err)
	case medicaid:
		return nil, MsgMedicaidContractPrice, nil
	case paidElsewhere != 0:
		return nil, MsgPaidElsewhere, nil
	case paidCents > priceCents:
		return nil, MsgPaidPastPrice, nil
	}
	return newContractPrice(priceCents, paidCents), "", nil
}

// chosenContractPrice is contractPrice for a draft that chose to print it,
// writing the refusal itself, and nil for one that did not.
func chosenContractPrice(ctx context.Context, w http.ResponseWriter, tx *sql.Tx, engagementID string, chosen bool, paidCents int64) (*ContractPrice, bool) {
	if !chosen {
		return nil, true
	}
	price, refusal, err := contractPrice(ctx, tx, engagementID, paidCents)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return nil, false
	}
	if refusal != "" {
		refuse(w, refusal, DetailContractPrice, refusal)
		return nil, false
	}
	return price, true
}
