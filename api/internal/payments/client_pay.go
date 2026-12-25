package payments

import (
	"database/sql"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/cardpayments"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/stripemode"
)

// Refusals a Client reads when an Invoice cannot be paid in the portal
// (#1020). They state the product's own record and nothing about anyone's
// conduct (#982), and they are written for her, not for a Staff member.
const (
	// msgClientInvoiceByHand is the refusal for a by-hand Invoice: it has
	// no PaymentIntent, so there is nothing to pay in the browser by
	// construction (#980). The Invoice page names the
	// Practice to pay in place of a pay control (#983).
	msgClientInvoiceByHand = "This invoice is paid directly, not online."
	// msgClientInvoiceNotOpen is the refusal for an Invoice that is paid,
	// void or written off. Nothing is waiting on her.
	msgClientInvoiceNotOpen = "This invoice isn't waiting for a payment."
	// msgClientCannotPayYet is the refusal when the Practice's Stripe
	// account is not connected or cannot take a card, which the Practice
	// can fix and she cannot.
	msgClientCannotPayYet = "Online payment isn't set up yet."
	// msgClientPaymentUnavailable is the answer when Stripe itself could not
	// be reached or would not give the Invoice a payment. She can try again.
	msgClientPaymentUnavailable = "We could not start this payment. Try again."
	// msgClientPaymentOnItsWay is the refusal while her payment on an open
	// Invoice is still settling (#2225): there is nothing more for her to
	// pay, and Stripe would refuse to confirm a processing PaymentIntent
	// again.
	msgClientPaymentOnItsWay = "Your payment is on its way."
)

// clientPaymentRules limits the pay-secret endpoint as a heavy one
// (docs/api-design.md section 6): every call reaches Stripe live. The
// session rule bounds one Client, the Invoice rule bounds hammering one
// Invoice from any number of sessions, and the IP rule bounds volume
// across many Invoices. Sized for a Client opening the Invoice page a few
// times while she finds her card, well below a script's rate.
var clientPaymentRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(30, time.Hour),
	ratelimit.PathValueRule("invoiceId", 30, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

// ClientPaymentResponse is what the browser needs to mount the Payment
// Element on one Invoice (#1020) and nothing more. StripeAccountID is the
// Practice's connected account, resolved here and never taken from the
// request: the Element is constructed with it as `stripeAccount`, and it
// is an identifier, not a credential. PublishableKey is the platform's
// public key, which is meant to reach a browser. No secret key, and no
// other account credential, crosses.
type ClientPaymentResponse struct {
	ClientSecret    string `json:"clientSecret"`
	StripeAccountID string `json:"stripeAccountId"`
	PublishableKey  string `json:"publishableKey"`
}

// payableInvoiceQuery resolves the one Invoice she asked for, and the
// Practice's connected account behind it, in a single read through her own
// Client-portal transaction: an Invoice outside her Engagement is zero rows.
const payableInvoiceQuery = `SELECT i.status, i.stripe_payment_intent_id, i.payment_intent_attempt, i.billing_mode, i.amount_cents, i.currency, p.stripe_connect_account_id, p.for_testing, ` + cardpayments.ClientsCanPayExpr + `, ` + paymentProcessingExpr + `
	FROM invoices i
	JOIN contracts c ON c.id = i.contract_id
	JOIN engagements e ON e.id = c.engagement_id
	JOIN practices p ON p.id = e.practice_id
	WHERE c.engagement_id = $1 AND i.id = $2`

// paymentIntentKey is the idempotency key CreatePaymentIntent is called
// with: the Invoice id and how many of its PaymentIntents were canceled and
// forgotten, so a retry after a lost response returns the PaymentIntent the
// first call made, while one made after a cancellation is a new one. It
// carries nothing about the Client.
func paymentIntentKey(invoiceID string, attempt int) string {
	return "invoice-" + invoiceID + "-" + strconv.Itoa(attempt)
}

// ClientGetPaymentHandler returns the client secret, connected account and
// publishable key the portal's Payment Element mounts with, for one of her
// own open, by-card Invoices (#1020). The first visit creates the Invoice's
// one PaymentIntent on the Practice's connected account and stores its id on
// the Invoice; every later visit retrieves that same PaymentIntent, a failed
// attempt's included, and replaces one that was canceled (#3424). It is a live call to Stripe on every use and
// the secret is a credential for one payment, so it is a separate route
// from the Invoice read (#1011) and is never cached.
//
// Refused: an Invoice that is not hers or not there (404, the same words
// as the read), a by-hand Invoice, an Invoice that is not open, one with
// a payment already on its way (#2225), and a
// Practice that cannot take a card yet, or a deployment with no publishable
// key (each 409). publishableKeys are the platform's public keys from
// configuration, one for each Stripe account.
//
// Must be mounted behind clientauth.Middleware.
func ClientGetPaymentHandler(clients stripemode.Pair[Client], publishableKeys stripemode.Pair[string]) apierr.Endpoint[ClientPaymentResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[ClientPaymentResponse], r *http.Request, c clientauth.Call) {
		invoiceID, ok := clientInvoiceID(w, r)
		if !ok {
			return
		}

		var inv payableInvoice
		err := c.Tx.QueryRowContext(r.Context(), payableInvoiceQuery, c.EngagementID, invoiceID).
			Scan(&inv.status, &inv.paymentIntentID, &inv.attempt, &inv.billingMode, &inv.amountCents, &inv.currency, &inv.accountID, &inv.forTesting, &inv.clientsCanPay, &inv.paymentProcessing)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgClientInvoiceNotFound, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		publishableKey := publishableKeys.For(inv.forTesting)
		payable, refusal := TransitionClientPay.Check(inv.status, railOf(inv.billingMode))
		switch {
		case !payable:
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
			return
		case inv.paymentProcessing:
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgClientPaymentOnItsWay, nil)
			return
		// The Practice's own setup (#2039): a code of its own, so the
		// portal states it as a fact about the Practice and not as an error.
		case !inv.accountID.Valid || !inv.clientsCanPay:
			apierr.Write(w, http.StatusConflict, apierr.CodeCardPaymentsNotSetUp, msgClientCannotPayYet, nil)
			return
		// A blank publishable key is a deployment that has not been given
		// one: the Element cannot be constructed without it, and no blank
		// key is handed to a browser to find that out. That is ours, not
		// the Practice's, so it keeps the generic code and reads as an error.
		case publishableKey == "":
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgClientCannotPayYet, nil)
			return
		}

		intent, ok := payableIntent(w, r, c, clients.For(inv.forTesting), invoiceID, inv)
		if !ok {
			return
		}
		if intent.Status == PaymentIntentStatusSucceeded {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgClientPaymentOnItsWay, nil)
			return
		}
		if intent.ClientSecret == "" {
			log.Print("payments: a stored payment intent has no usable secret")
			apierr.WriteError(w, msgClientPaymentUnavailable, http.StatusBadGateway)
			return
		}

		// A credential: no caller and no intermediary may keep it.
		w.Header().Set("Cache-Control", "no-store")
		apierr.WriteJSON(w, http.StatusOK, ClientPaymentResponse{
			ClientSecret:    intent.ClientSecret,
			StripeAccountID: inv.accountID.String,
			PublishableKey:  publishableKey,
		})
	})
}

// payableInvoice is the one scanned payableInvoiceQuery row.
type payableInvoice struct {
	status                           invoicestatus.Status
	paymentIntentID, accountID       sql.NullString
	billingMode, currency            string
	amountCents                      int64
	attempt                          int
	forTesting                       bool
	clientsCanPay, paymentProcessing bool
}

// payableIntent is the Invoice's one PaymentIntent: retrieved when the
// Invoice already stores one that is not canceled, else created on the
// connected account from the Invoice's amount and currency and stored. A
// stored PaymentIntent Stripe canceled (a by-hand Payment that was reversed,
// or a cancel made in the Dashboard) is forgotten first, which counts the
// attempt, so the new one is made under a new idempotency key. Two first
// visits at once both create it under the same idempotency key, so both get
// the same PaymentIntent, and storing it twice changes nothing. ok=false
// means the response is already written.
func payableIntent(w http.ResponseWriter, r *http.Request, c clientauth.Call, client Client, invoiceID string, inv payableInvoice) (PaymentIntent, bool) {
	accountID, attempt := inv.accountID.String, inv.attempt
	if inv.paymentIntentID.Valid {
		intent, err := client.RetrievePaymentIntent(r.Context(), accountID, inv.paymentIntentID.String)
		if err != nil {
			log.Printf("payments: payment intent retrieve failed: %v", err)
			apierr.WriteError(w, msgClientPaymentUnavailable, http.StatusBadGateway)
			return PaymentIntent{}, false
		}
		if intent.Status != PaymentIntentStatusCanceled {
			return intent, true
		}
		var forgotten sql.NullInt64
		if err := c.Tx.QueryRowContext(r.Context(), `SELECT invoice_forget_payment_intent($1, $2)`, invoiceID, inv.paymentIntentID.String).Scan(&forgotten); err != nil || !forgotten.Valid {
			// coverage:ignore reason: DB query failure, or a concurrent visit forgot it first; not exercised by unit tests
			log.Printf("payments: forget canceled payment intent: %v", pgerr.Loggable(err))
			apierr.WriteError(w, msgClientPaymentUnavailable, http.StatusBadGateway)
			return PaymentIntent{}, false
		}
		attempt = int(forgotten.Int64)
	}

	intent, err := client.CreatePaymentIntent(r.Context(), accountID, inv.amountCents, inv.currency, paymentIntentKey(invoiceID, attempt))
	if err != nil {
		log.Printf("payments: payment intent create failed: %v", err)
		apierr.WriteError(w, msgClientPaymentUnavailable, http.StatusBadGateway)
		return PaymentIntent{}, false
	}
	if _, err := c.Tx.ExecContext(r.Context(), `SELECT invoice_attach_payment_intent($1, $2)`, invoiceID, intent.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return PaymentIntent{}, false
	}
	return intent, true
}
