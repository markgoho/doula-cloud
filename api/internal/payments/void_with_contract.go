package payments

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
)

// VoidWithContract voids a Contract's chosen Invoices as each one's own Void
// does (endInvoice). Every one is locked and checked before the first is
// voided, so a stale choice is refused with every change named and before
// Stripe is told to cancel anything. A card payment canceled before a later
// Invoice is refused stays canceled: the Client's next visit starts another
// (payableIntent).
func VoidWithContract(clients stripemode.Pair[Client]) contracts.InvoiceVoider {
	return func(ctx context.Context, c staffauth.Call, contractID string, invoiceIDs []string) (*contracts.InvoiceVoidRefusal, error) {
		var changed []string
		for _, id := range invoiceIDs {
			voidable, err := lockVoidable(ctx, c.Tx, contractID, id)
			if errors.Is(err, sql.ErrNoRows) {
				return &contracts.InvoiceVoidRefusal{Status: http.StatusBadRequest, Message: contracts.MsgInvoiceNotOnContract}, nil
			}
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return nil, err
			}
			if !voidable {
				changed = append(changed, id)
			}
		}
		if len(changed) > 0 {
			return &contracts.InvoiceVoidRefusal{Changed: changed}, nil
		}
		for _, id := range invoiceIDs {
			refused, err := endInvoice(ctx, clients, c, id, TransitionVoid, activity.ActionInvoiceVoided)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return nil, err
			}
			if refused != nil && refused.status == http.StatusConflict {
				return &contracts.InvoiceVoidRefusal{Changed: []string{id}}, nil
			}
			if refused != nil {
				return &contracts.InvoiceVoidRefusal{Status: refused.status, Message: refused.message}, nil
			}
		}
		return nil, nil //nolint:nilnil // no refusal and no failure is every Invoice voided
	}
}

func lockVoidable(ctx context.Context, tx *sql.Tx, contractID, invoiceID string) (bool, error) {
	var status invoicestatus.Status
	var billingMode BillingMode
	var onItsWay bool
	if err := tx.QueryRowContext(ctx,
		`SELECT i.status, i.billing_mode, `+invoicestatus.PaymentOnItsWayExpr+`
		   FROM invoices i WHERE i.id = $1 AND i.contract_id = $2 FOR UPDATE`, invoiceID, contractID,
	).Scan(&status, &billingMode, &onItsWay); err != nil {
		return false, fmt.Errorf("payments: lock invoice to void: %w", err)
	}
	ok, _ := TransitionVoid.Check(status, billingMode)
	return ok && !onItsWay, nil
}
