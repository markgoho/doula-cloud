package payments_test

import (
	"errors"
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// settleActs are the three acts that settle an open Invoice without the
// card (#3426): each first looks at the Invoice's stored PaymentIntent, and
// each refuses with its own sentence while a payment is on its way.
var settleActs = []struct {
	name    string
	path    func(invoiceID string) string
	body    func(t *testing.T) reqtest.Option
	ok      int
	status  string
	refusal string
}{
	{
		name: "recording", path: paymentsPath, ok: http.StatusCreated, status: invoiceStatusPaid, refusal: payments.MsgPaymentOnItsWay,
		body: func(t *testing.T) reqtest.Option {
			return paymentRequest(payments.PaymentMethodCheck, "", todayInSeededZone(t))
		},
	},
	{
		name: "voiding", ok: http.StatusOK, path: func(id string) string { return invoiceActionPath(id, "void") }, status: invoiceStatusVoid, refusal: payments.MsgPaymentOnItsWayCannotEnd,
		body: func(*testing.T) reqtest.Option { return reqtest.RawJSON([]byte("{}")) },
	},
	{
		name: "writing off", ok: http.StatusOK, path: func(id string) string { return invoiceActionPath(id, "write-off") }, status: invoiceStatusUncollectible, refusal: payments.MsgPaymentOnItsWayCannotEnd,
		body: func(*testing.T) reqtest.Option { return reqtest.RawJSON([]byte("{}")) },
	},
}

func (e *env) setPaymentIntentStatus(paymentIntentID string, status payments.PaymentIntentStatus) {
	e.T.Helper()
	if e.Stripe.PaymentIntents == nil {
		e.Stripe.PaymentIntents = map[string]payments.PaymentIntent{}
	}
	e.Stripe.PaymentIntents[paymentIntentID] = payments.PaymentIntent{ID: paymentIntentID, Status: status}
}

// TestSettleWithoutCard_RefusedWhileThePaymentIsOnItsWay proves each act is
// refused, and writes nothing and cancels nothing, while Stripe says the
// PaymentIntent is processing or has succeeded, or DoulaCloud has already
// marked a payment on its way.
func TestSettleWithoutCard_RefusedWhileThePaymentIsOnItsWay(t *testing.T) {
	for _, act := range settleActs {
		for _, tc := range []struct {
			name  string
			setup func(e *env, invoiceID, paymentIntentID string)
		}{
			{"Stripe says processing", func(e *env, _, pi string) { e.setPaymentIntentStatus(pi, "processing") }},
			{"Stripe says succeeded", func(e *env, _, pi string) { e.setPaymentIntentStatus(pi, "succeeded") }},
			{"DoulaCloud marked it on its way", func(e *env, invoiceID, _ string) { markProcessing(e.T, e.DB, invoiceID) }},
		} {
			t.Run(act.name+"/"+tc.name, func(t *testing.T) {
				e := newEnv(t)
				invoiceID := e.stripeInvoice("pi_settle_refused", "acct_settle_refused")
				tc.setup(e, invoiceID, "pi_settle_refused")

				out := e.postRefused(act.path(invoiceID), http.StatusConflict, act.body(t))

				if out.Code != apierr.CodeFailedPrecondition || out.Message != act.refusal {
					t.Fatalf("refusal = %+v, want %s %q", out, apierr.CodeFailedPrecondition, act.refusal)
				}
				if status := invoiceStatusFor(t, e.DB, invoiceID); status != invoiceStatusOpen {
					t.Fatalf("invoice status = %q, want unchanged %q", status, invoiceStatusOpen)
				}
				if got := len(e.Stripe.CancelPaymentIntentCalls); got != 0 {
					t.Fatalf("cancel calls = %d, want 0", got)
				}
				if got := paymentsForInvoice(t, e.DB, invoiceID); len(got) != 0 {
					t.Fatalf("payments for invoice = %d, want 0", len(got))
				}
			})
		}
	}
}

// TestSettleWithoutCard_CancelsAnUnfinishedPaymentIntentFirst proves each act
// cancels a PaymentIntent that can still be paid, sending only the account
// and its id, then goes ahead and keeps its Activity entry.
func TestSettleWithoutCard_CancelsAnUnfinishedPaymentIntentFirst(t *testing.T) {
	activities := map[string]string{"recording": "payment_recorded", "voiding": "invoice_voided", "writing off": "invoice_written_off"}
	for _, act := range settleActs {
		for _, status := range []payments.PaymentIntentStatus{"requires_confirmation", "requires_action"} {
			t.Run(act.name+"/"+string(status), func(t *testing.T) {
				e := newEnv(t)
				invoiceID := e.stripeInvoice("pi_unfinished", "acct_unfinished")
				e.setPaymentIntentStatus("pi_unfinished", status)
				engagementID := testdb.Scalar[string](t, e.DB.Admin, `SELECT c.engagement_id FROM invoices i JOIN contracts c ON c.id = i.contract_id WHERE i.id = $1`, invoiceID)

				e.expect(http.MethodPost, act.path(invoiceID), act.ok, act.body(t))

				want := []payments.FakeCancelPaymentIntentCall{{AccountID: "acct_unfinished", PaymentIntentID: "pi_unfinished"}}
				if got := e.Stripe.CancelPaymentIntentCalls; len(got) != 1 || got[0] != want[0] {
					t.Fatalf("cancel calls = %+v, want %+v", got, want)
				}
				if got := invoiceStatusFor(t, e.DB, invoiceID); got != act.status {
					t.Fatalf("invoice status = %q, want %q", got, act.status)
				}
				if stored, attempt := storedPaymentIntentAndAttempt(t, e.DB.Admin, invoiceID); stored.Valid || attempt != 1 {
					t.Fatalf("stored PaymentIntent = %+v attempt = %d, want it forgotten and attempt 1", stored, attempt)
				}
				if got := e.activityCount(activities[act.name], engagementID); got != 1 {
					t.Fatalf("%s activity rows = %d, want 1", activities[act.name], got)
				}
			})
		}
	}
}

// TestSettleWithoutCard_AnInvoiceWithNoLivePaymentIntentCancelsNothing proves
// an Invoice that never had a PaymentIntent, or whose PaymentIntent Stripe
// already canceled, goes ahead without a cancel call.
func TestSettleWithoutCard_AnInvoiceWithNoLivePaymentIntentCancelsNothing(t *testing.T) {
	for _, act := range settleActs {
		t.Run(act.name+"/by hand", func(t *testing.T) {
			e := newEnv(t)
			_, invoiceID := e.byHandInvoice()

			e.expect(http.MethodPost, act.path(invoiceID), act.ok, act.body(t))

			if got := len(e.Stripe.CancelPaymentIntentCalls) + len(e.Stripe.RetrievePaymentIntentCalls); got != 0 {
				t.Fatalf("Stripe PaymentIntent calls = %d, want 0", got)
			}
		})
		t.Run(act.name+"/already canceled", func(t *testing.T) {
			e := newEnv(t)
			invoiceID := e.stripeInvoice("pi_gone", "acct_gone")
			e.setPaymentIntentStatus("pi_gone", "canceled")

			e.expect(http.MethodPost, act.path(invoiceID), act.ok, act.body(t))

			if got := len(e.Stripe.CancelPaymentIntentCalls); got != 0 {
				t.Fatalf("cancel calls = %d, want 0", got)
			}
			if got := invoiceStatusFor(t, e.DB, invoiceID); got != act.status {
				t.Fatalf("invoice status = %q, want %q", got, act.status)
			}
		})
	}
}

// TestSettleWithoutCard_StripeFailureLeavesTheInvoiceAsItWas proves an act
// whose PaymentIntent cannot be read or canceled fails closed: nothing is
// written, because a card payment could still land.
func TestSettleWithoutCard_StripeFailureLeavesTheInvoiceAsItWas(t *testing.T) {
	for _, act := range settleActs {
		for _, tc := range []struct {
			name string
			fail func(f *payments.FakeClient)
		}{
			{"read fails", func(f *payments.FakeClient) { f.RetrievePaymentIntentErr = errors.New("stripe down") }},
			{"cancel fails", func(f *payments.FakeClient) { f.CancelPaymentIntentErr = errors.New("stripe down") }},
		} {
			t.Run(act.name+"/"+tc.name, func(t *testing.T) {
				e := newEnv(t)
				invoiceID := e.stripeInvoice("pi_down", "acct_down")
				tc.fail(e.Stripe)

				out := e.postRefused(act.path(invoiceID), http.StatusBadGateway, act.body(t))

				if out.Message != payments.MsgCardPaymentUnreachable {
					t.Fatalf("message = %q, want %q", out.Message, payments.MsgCardPaymentUnreachable)
				}
				if got := invoiceStatusFor(t, e.DB, invoiceID); got != invoiceStatusOpen {
					t.Fatalf("invoice status = %q, want unchanged %q", got, invoiceStatusOpen)
				}
				if got := paymentsForInvoice(t, e.DB, invoiceID); len(got) != 0 {
					t.Fatalf("payments for invoice = %d, want 0", len(got))
				}
			})
		}
	}
}

// TestPostReversePaymentHandler_OnACardInvoiceSendsNothingToStripe proves
// reversing a by-hand Payment works on an Invoice raised by card, whatever
// mode it was raised under, and reaches Stripe not at all.
func TestPostReversePaymentHandler_OnACardInvoiceSendsNothingToStripe(t *testing.T) {
	e := newEnv(t)
	engagementID, invoiceID := e.cardInvoiceIn("pi_reverse", "acct_reverse")
	paymentID := e.record(invoiceID)

	e.Stripe.CancelPaymentIntentCalls, e.Stripe.RetrievePaymentIntentCalls = nil, nil
	e.reverse(invoiceID, paymentID, "logged against the wrong invoice")

	if status := invoiceStatusFor(t, e.DB, invoiceID); status != invoiceStatusOpen {
		t.Fatalf("invoice status = %q, want %q", status, invoiceStatusOpen)
	}
	if got := e.activityCount("payment_reversed", engagementID); got != 1 {
		t.Fatalf("payment_reversed activity rows = %d, want 1", got)
	}
	if got := len(e.Stripe.CancelPaymentIntentCalls) + len(e.Stripe.RetrievePaymentIntentCalls) + len(e.Stripe.CreateRefundCalls); got != 0 {
		t.Fatalf("Stripe calls = %d, want 0", got)
	}
}
