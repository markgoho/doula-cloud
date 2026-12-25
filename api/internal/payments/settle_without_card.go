package payments

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/stripemode"
)

// settleWithoutCard asks the Invoice's stored PaymentIntent before a Staff
// member records a Payment by hand, voids or writes off the Invoice (#3426),
// so a card payment can never land on an Invoice that was settled another
// way. A payment on its way or taken is refused with onItsWay; a
// PaymentIntent that can still be paid is canceled, sending Stripe only the
// connected account and its id, and forgotten, so an Invoice a reversal
// reopens is payable by card again under a new one; an Invoice with no PaymentIntent, or one
// Stripe already canceled, has nothing to hold. When Stripe cannot be
// reached the act fails closed.
func settleWithoutCard(ctx context.Context, tx *sql.Tx, clients stripemode.Pair[Client], invoiceID, onItsWay string) (*invoiceRefusal, error) {
	held := &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeFailedPrecondition, message: onItsWay}
	unreachable := &invoiceRefusal{status: http.StatusBadGateway, code: apierr.CodeForStatus(http.StatusBadGateway), message: MsgCardPaymentUnreachable}
	var paymentIntentID, accountID sql.NullString
	var onItsWayHere, forTesting bool
	if err := tx.QueryRowContext(ctx,
		`SELECT i.stripe_payment_intent_id, i.payment_processing_since IS NOT NULL, p.stripe_connect_account_id, p.for_testing
		   FROM invoices i
		   JOIN practices p ON p.id = i.practice_id
		  WHERE i.id = $1`, invoiceID,
	).Scan(&paymentIntentID, &onItsWayHere, &accountID, &forTesting); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: settle without card: %w", err)
	}
	if onItsWayHere {
		return held, nil
	}
	if !paymentIntentID.Valid || !accountID.Valid {
		return nil, nil //nolint:nilnil // no refusal and no failure is nothing to hold
	}

	client := clients.For(forTesting)
	intent, err := client.RetrievePaymentIntent(ctx, accountID.String, paymentIntentID.String)
	if err != nil {
		log.Printf("payments: settle without card: payment intent retrieve failed: %v", err)
		return unreachable, nil
	}
	switch intent.Status {
	case PaymentIntentStatusProcessing, PaymentIntentStatusSucceeded:
		return held, nil
	case PaymentIntentStatusCanceled:
		return nil, nil //nolint:nilnil // no refusal and no failure is nothing to hold
	}
	if err := client.CancelPaymentIntent(ctx, accountID.String, paymentIntentID.String); err != nil {
		log.Printf("payments: settle without card: payment intent cancel failed: %v", err)
		return unreachable, nil
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE invoices SET stripe_payment_intent_id = NULL, payment_intent_attempt = payment_intent_attempt + 1 WHERE id = $1`, invoiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: forget the canceled card payment: %w", err)
	}
	return nil, nil //nolint:nilnil // no refusal and no failure is nothing left to hold
}
