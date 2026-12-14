package payments

import (
	"database/sql"
	"log"
	"net/http"

	"doula-cloud/api/internal/apierr"
)

// settleWithoutCard asks the Invoice's stored PaymentIntent before a Staff
// member records a Payment by hand, voids or writes off the Invoice (#3426),
// so a card payment can never land on an Invoice that was settled another
// way. A payment on its way or taken is refused with onItsWay; a
// PaymentIntent that can still be paid is canceled, sending Stripe only the
// connected account and its id, and forgotten, so an Invoice a reversal
// reopens is payable by card again under a new one; an Invoice with no PaymentIntent, or one
// Stripe already canceled, has nothing to hold. When Stripe cannot be
// reached the act fails closed. ok=false means the response is written.
func settleWithoutCard(w http.ResponseWriter, r *http.Request, tx *sql.Tx, client Client, invoiceID, onItsWay string) (ok bool) {
	var paymentIntentID, accountID sql.NullString
	var onItsWayHere bool
	if err := tx.QueryRowContext(r.Context(),
		`SELECT i.stripe_payment_intent_id, i.payment_processing_since IS NOT NULL, p.stripe_connect_account_id
		   FROM invoices i
		   JOIN practices p ON p.id = i.practice_id
		  WHERE i.id = $1`, invoiceID,
	).Scan(&paymentIntentID, &onItsWayHere, &accountID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if onItsWayHere {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, onItsWay, nil)
		return false
	}
	if !paymentIntentID.Valid || !accountID.Valid {
		return true
	}

	intent, err := client.RetrievePaymentIntent(r.Context(), accountID.String, paymentIntentID.String)
	if err != nil {
		log.Printf("payments: settle without card: payment intent retrieve failed: %v", err)
		apierr.WriteError(w, MsgCardPaymentUnreachable, http.StatusBadGateway)
		return false
	}
	switch intent.Status {
	case PaymentIntentStatusProcessing, PaymentIntentStatusSucceeded:
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, onItsWay, nil)
		return false
	case PaymentIntentStatusCanceled:
		return true
	}
	if err := client.CancelPaymentIntent(r.Context(), accountID.String, paymentIntentID.String); err != nil {
		log.Printf("payments: settle without card: payment intent cancel failed: %v", err)
		apierr.WriteError(w, MsgCardPaymentUnreachable, http.StatusBadGateway)
		return false
	}
	if _, err := tx.ExecContext(r.Context(),
		`UPDATE invoices SET stripe_payment_intent_id = NULL, payment_intent_attempt = payment_intent_attempt + 1 WHERE id = $1`, invoiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}
