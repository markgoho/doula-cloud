package payments

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/money"
)

const fieldAmountCents = "amountCents"

const (
	msgAmountNotPositive = "Enter an amount more than $0.00."
	msgNothingToBill     = "Every dollar of this Contract is already billed, so there is nothing left to bill."
	msgAmountIsNotYours  = "You can't choose the amount of this Invoice. It bills everything left on the Contract."

	detailAmountNotPositive = "Amount must be more than $0.00"
)

// ContractBilling is how much of a Contract's price its Invoices have
// billed. Billed is the amounts of every Invoice that is not void, so a
// written-off Invoice still counts; UnbilledCents is what remains, and
// never goes below zero.
type ContractBilling struct {
	// ContractID is the Contract these figures are of, so a reader can tell
	// its Invoices from an earlier Contract's.
	ContractID    string `json:"contractId"`
	PriceCents    int64  `json:"priceCents"`
	BilledCents   int64  `json:"billedCents"`
	UnbilledCents int64  `json:"unbilledCents"`
}

// contractBilling reads what contractID has billed so far against its
// price.
func contractBilling(ctx context.Context, tx *sql.Tx, contractID string, priceCents int64) (ContractBilling, error) {
	var billed int64
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(amount_cents), 0)::bigint FROM invoices WHERE contract_id = $1 AND status <> 'void'`, contractID,
	).Scan(&billed)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ContractBilling{}, fmt.Errorf("payments: sum billed invoices: %w", err)
	}
	return ContractBilling{ContractID: contractID, PriceCents: priceCents, BilledCents: billed, UnbilledCents: max(priceCents-billed, 0)}, nil
}

// invoiceRefusal is one refused answer about an Invoice being raised, held
// rather than written so that a payment schedule can say which of its
// parts it is about.
type invoiceRefusal struct {
	status  int
	code    apierr.Code
	message string
	field   string
	detail  string
}

func badField(message, field, detail string) *invoiceRefusal {
	return &invoiceRefusal{http.StatusBadRequest, apierr.CodeInvalidArgument, message, field, detail}
}

func (rf *invoiceRefusal) write(w http.ResponseWriter) {
	var details map[string]string
	if rf.field != "" {
		details = map[string]string{rf.field: rf.detail}
	}
	apierr.Write(w, rf.status, rf.code, rf.message, details)
}

// invoiceAmount is the amount an Invoice is raised for: the amount the
// request names, or everything not yet billed when it names none. It is
// refused when nothing is left to bill, or when the amount is not more
// than zero or is more than what is left.
func invoiceAmount(req CreateInvoiceRequest, billing ContractBilling) (int64, *invoiceRefusal) {
	if billing.UnbilledCents == 0 {
		return 0, &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeFailedPrecondition, message: msgNothingToBill}
	}
	if req.AmountCents == nil {
		return billing.UnbilledCents, nil
	}
	amountCents := *req.AmountCents
	if amountCents <= 0 {
		return 0, badField(msgAmountNotPositive, fieldAmountCents, detailAmountNotPositive)
	}
	if amountCents > billing.UnbilledCents {
		left := money.Dollars(billing.UnbilledCents)
		return 0, badField(fmt.Sprintf("That is more than the %s still left to bill on this Contract.", left),
			fieldAmountCents, fmt.Sprintf("Amount can't be more than %s, what is left to bill", left))
	}
	return amountCents, nil
}
