package payments_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// These tests drive the Client-portal pay-secret route (#1020): what the
// Payment Element mounts with, for one of her own open, Stripe-rail
// Invoices, and every way it refuses.

const payAccountID = "acct_pay_fixture"

func clientPaymentPath(engagementID, invoiceID string) string {
	return clientInvoicesPath(engagementID, "/"+invoiceID+"/payment")
}

func TestClientGetPayment_ReturnsTheSecretForHerOpenStripeInvoice(t *testing.T) {
	db := testdb.New(t)
	const uid = "pay-success"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	seedConnectAccount(t, db, me.practiceID, payAccountID)
	invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "", invoiceStatusOpen, 5000, time.Now())
	fake := payments.NewFakeClient()
	srv := newClientMoneyServerWith(t, db, fake)

	status, body := getPortal(t, srv, portalSession(t, db, uid), clientPaymentPath(me.engagementID, invoiceID))
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", status, body)
	}
	var out payments.ClientPaymentResponse
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("decode: %v", err)
	}
	piID := "pi_fake_invoice-" + invoiceID + "-0"
	want := payments.ClientPaymentResponse{
		ClientSecret:    payments.FakePaymentIntentSecret(piID),
		StripeAccountID: payAccountID,
		PublishableKey:  testPublishableKey,
	}
	if out != want {
		t.Fatalf("response = %+v, want %+v", out, want)
	}
	wantCall := payments.FakeCreatePaymentIntentCall{AccountID: payAccountID, AmountCents: 5000, Currency: "usd", IdempotencyKey: "invoice-" + invoiceID + "-0"}
	if len(fake.CreatePaymentIntentCalls) != 1 || fake.CreatePaymentIntentCalls[0] != wantCall {
		t.Fatalf("create calls = %+v, want exactly %+v on the Practice's own account", fake.CreatePaymentIntentCalls, wantCall)
	}
	if stored := storedPaymentIntentID(t, db, invoiceID); stored.String != piID {
		t.Fatalf("stored PaymentIntent = %v, want %q", stored, piID)
	}
	// Nothing broader than the three fields crosses.
	for _, leak := range []string{"sk_", "stripe_customer", "contract"} {
		if strings.Contains(body, leak) {
			t.Fatalf("body leaks %q: %s", leak, body)
		}
	}
}

// TestClientGetPayment_OpeningThePayScreenTwiceReusesOnePaymentIntent is
// #3424's reuse rule: the first visit makes the Invoice's PaymentIntent, the
// second retrieves it, and both hand the browser the same secret -- also
// after an attempt failed, since a failed attempt leaves the PaymentIntent
// open for the next.
func TestClientGetPayment_OpeningThePayScreenTwiceReusesOnePaymentIntent(t *testing.T) {
	w := newPayWorld(t, "pay-twice")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 5000, time.Now())

	_, first := w.get(t, invoiceID)
	_, second := w.get(t, invoiceID)

	if first != second {
		t.Fatalf("bodies differ:\n%s\n%s", first, second)
	}
	if len(w.stripe.CreatePaymentIntentCalls) != 1 {
		t.Fatalf("create calls = %d, want 1", len(w.stripe.CreatePaymentIntentCalls))
	}
	stored := storedPaymentIntentID(t, w.db, invoiceID).String
	if len(w.stripe.RetrievePaymentIntentCalls) != 1 || w.stripe.RetrievePaymentIntentCalls[0].PaymentIntentID != stored {
		t.Fatalf("retrieve calls = %+v, want one for %q", w.stripe.RetrievePaymentIntentCalls, stored)
	}
}

// TestClientGetPayment_AReopenedPayScreenAfterACancelMakesANewPaymentIntent
// proves a canceled PaymentIntent is forgotten for good: the next visit
// creates another under a new idempotency key rather than being handed the
// canceled one Stripe would return for the old key.
func TestClientGetPayment_AReopenedPayScreenAfterACancelMakesANewPaymentIntent(t *testing.T) {
	w := newPayWorld(t, "pay-after-cancel")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 5000, time.Now())
	if status, body := w.get(t, invoiceID); status != http.StatusOK {
		t.Fatalf("first visit status %d body %s", status, body)
	}
	first := storedPaymentIntentID(t, w.db, invoiceID).String
	hook := newConnectWebhookServerWith(w.db, plainClient())
	t.Cleanup(hook.Close)
	deliverConnect(t, hook, paymentCanceledPayload(t, "evt_cancel_reopen", payAccountID, first))

	status, body := w.get(t, invoiceID)

	if status != http.StatusOK {
		t.Fatalf("second visit status %d body %s, want 200", status, body)
	}
	if len(w.stripe.CreatePaymentIntentCalls) != 2 {
		t.Fatalf("create calls = %d, want 2", len(w.stripe.CreatePaymentIntentCalls))
	}
	keys := []string{w.stripe.CreatePaymentIntentCalls[0].IdempotencyKey, w.stripe.CreatePaymentIntentCalls[1].IdempotencyKey}
	if keys[0] == keys[1] || keys[1] != "invoice-"+invoiceID+"-1" {
		t.Fatalf("idempotency keys = %v, want a new one ending -1", keys)
	}
	if second := storedPaymentIntentID(t, w.db, invoiceID).String; second == "" || second == first {
		t.Fatalf("stored PaymentIntent = %q, want a new one (was %q)", second, first)
	}
}

// TestClientGetPayment_ACanceledStoredPaymentIntentIsForgottenAndReplaced
// proves a PaymentIntent canceled behind DoulaCloud's back (the Dashboard, or
// a cancel whose event never cleared it) does not strand the Invoice: the pay
// screen forgets it, counts the attempt, and makes a new one.
func TestClientGetPayment_ACanceledStoredPaymentIntentIsForgottenAndReplaced(t *testing.T) {
	w := newPayWorld(t, "pay-stored-canceled")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "pi_gone", invoiceStatusOpen, 5000, time.Now())
	w.stripe.PaymentIntents = map[string]payments.PaymentIntent{"pi_gone": {ID: "pi_gone", ClientSecret: "s", Status: statusCanceled}}

	status, body := w.get(t, invoiceID)

	if status != http.StatusOK {
		t.Fatalf("status %d body %s, want 200", status, body)
	}
	if len(w.stripe.CreatePaymentIntentCalls) != 1 || w.stripe.CreatePaymentIntentCalls[0].IdempotencyKey != "invoice-"+invoiceID+"-1" {
		t.Fatalf("create calls = %+v, want one under the key ending -1", w.stripe.CreatePaymentIntentCalls)
	}
	if stored := storedPaymentIntentID(t, w.db, invoiceID).String; stored != "pi_fake_invoice-"+invoiceID+"-1" {
		t.Fatalf("stored PaymentIntent = %q, want the new one", stored)
	}
}

// TestClientGetPayment_RefusesAPaymentIntentThatCannotBePaid covers the two
// states a stored PaymentIntent can be in that no payment form should open
// on: one that already succeeded (the money is on its way into our record)
// and one with no secret to open it with.
func TestClientGetPayment_RefusesAPaymentIntentThatCannotBePaid(t *testing.T) {
	cases := []struct {
		name   string
		intent payments.PaymentIntent
		status int
	}{
		{statusSucceeded, payments.PaymentIntent{ID: "pi_done", ClientSecret: "s", Status: statusSucceeded}, http.StatusConflict},
		{"no secret", payments.PaymentIntent{ID: "pi_bare", Status: "requires_payment_method"}, http.StatusBadGateway},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := newPayWorld(t, "pay-"+strings.ReplaceAll(tc.name, " ", "-"))
			invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, tc.intent.ID, invoiceStatusOpen, 5000, time.Now())
			w.stripe.PaymentIntents = map[string]payments.PaymentIntent{tc.intent.ID: tc.intent}

			status, body := w.get(t, invoiceID)

			if status != tc.status || strings.Contains(body, "clientSecret") {
				t.Fatalf("status %d body %s, want %d and no secret", status, body, tc.status)
			}
		})
	}
}

func TestClientGetPayment_SetsNoStoreOnTheCredential(t *testing.T) {
	db := testdb.New(t)
	const uid = "pay-no-store"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	seedConnectAccount(t, db, me.practiceID, payAccountID)
	invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "in_pay_cache", invoiceStatusOpen, 5000, time.Now())
	srv := newClientMoneyServer(t, db)

	resp := reqtest.Get(t, srv.URL+clientPaymentPath(me.engagementID, invoiceID), reqtest.Session(portalSession(t, db, uid)))
	defer func() { _ = resp.Body.Close() }()
	if got := resp.Header.Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}
	if resp.Header.Get("RateLimit-Limit") == "" {
		t.Fatal("no RateLimit-Limit header: the heavy endpoint is not rate limited")
	}
}

// TestClientGetPayment_AnInvoiceOnAVoidedContractIsStillShownAndPayable is the
// portal's half of #4323: what Staff's screens call owed, the Client sees in
// the total to pay and can pay, with and without a newer Contract.
func TestClientGetPayment_AnInvoiceOnAVoidedContractIsStillShownAndPayable(t *testing.T) {
	w := newPayWorld(t, "pay-voided-contract")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 5000, time.Now())
	if _, err := w.db.Admin.ExecContext(t.Context(),
		`UPDATE contracts SET status = 'voided', voided_at = now() WHERE id = $1`, w.me.contractID); err != nil {
		t.Fatalf("void contract: %v", err)
	}

	for _, newer := range []string{"none", "sent"} {
		if newer != "none" {
			seedContractWithStatus(t, w.db, w.me.engagementID, newer)
		}
		list := readClientInvoices(t, w.srv, w.session, w.me.engagementID, "")
		if len(list.Items) != 1 || list.Items[0].ID != invoiceID || list.TotalToPayCents != 5000 || list.TotalToPayCount != 1 {
			t.Errorf("newer Contract %s: list = %+v, want the one Invoice and 5000 to pay", newer, list)
		}
		if status, body := w.get(t, invoiceID); status != http.StatusOK {
			t.Errorf("newer Contract %s: pay status %d body %s, want 200", newer, status, body)
		}
	}
	if stored := storedPaymentIntentID(t, w.db, invoiceID); !stored.Valid {
		t.Error("no PaymentIntent was stored on the Invoice")
	}
}
