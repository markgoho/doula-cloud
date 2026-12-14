package payments_test

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// textNotWaiting is the refusal a paid, void or written-off Invoice reads.
const textNotWaiting = "not waiting for a payment"

// payWorld is a Client at a Practice that can take a card, with the fake
// Stripe the mounted route talks to and a session for her.
type payWorld struct {
	db      *testdb.DB
	me      clientMoney
	stripe  *payments.FakeClient
	srv     *httptest.Server
	session string
}

func newPayWorld(t *testing.T, uid string) payWorld {
	t.Helper()
	db := testdb.New(t)
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	seedConnectAccount(t, db, me.practiceID, payAccountID)
	fake := payments.NewFakeClient()
	return payWorld{db, me, fake, newClientMoneyServerWith(t, db, fake), portalSession(t, db, uid)}
}

// paymentIntentCalls is how many times the pay screen reached Stripe.
func (w payWorld) paymentIntentCalls() int {
	return len(w.stripe.CreatePaymentIntentCalls) + len(w.stripe.RetrievePaymentIntentCalls)
}

// get asks for the pay secret of invoiceID under this Client's Engagement.
func (w payWorld) get(t *testing.T, invoiceID string) (int, string) {
	t.Helper()
	return getPortal(t, w.srv, w.session, clientPaymentPath(w.me.engagementID, invoiceID))
}

// TestClientGetPayment_RefusesWhatCannotBePaid covers each refusal, and
// proves none of them reached Stripe.
func TestClientGetPayment_RefusesWhatCannotBePaid(t *testing.T) {
	w := newPayWorld(t, "pay-refusals")
	paid := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_pr_paid", invoiceStatusPaid, 100, time.Now())
	voided := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_pr_void", invoiceStatusVoid, 100, time.Now())
	written := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_pr_unc", invoiceStatusUncollectible, 100, time.Now())
	byHand := seedByHandInvoice(t, w.db, w.me.practiceID, w.me.contractID)

	cases := map[string]struct {
		id     string
		status int
		text   string
	}{
		invoiceStatusPaid:          {paid, http.StatusConflict, textNotWaiting},
		invoiceStatusVoid:          {voided, http.StatusConflict, textNotWaiting},
		invoiceStatusUncollectible: {written, http.StatusConflict, textNotWaiting},
		"by hand":                  {byHand, http.StatusConflict, "Your Practice collects this Invoice directly."},
	}
	for name, c := range cases {
		status, body := w.get(t, c.id)
		if status != c.status || !strings.Contains(body, c.text) {
			t.Errorf("%s: status %d body %s, want %d containing %q", name, status, body, c.status, c.text)
		}
	}
	if w.paymentIntentCalls() != 0 {
		t.Fatalf("a refused Invoice reached Stripe: %+v", w.stripe.CreatePaymentIntentCalls)
	}
}

// TestClientGetPayment_NeverReachesAnInvoiceThatIsNotHers is the boundary:
// a draft, another Client's, another Engagement's and a malformed id all
// read as the same 404, and none reaches Stripe.
func TestClientGetPayment_NeverReachesAnInvoiceThatIsNotHers(t *testing.T) {
	w := newPayWorld(t, "pay-notmine")
	other := seedClientMoney(t, w.db, "pay-notmine-other", "Other Client", "other@example.com")
	seedConnectAccount(t, w.db, other.practiceID, "acct_other")
	second := testdb.Scalar[string](t, w.db.Admin, `INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`,
		w.me.clientID, w.me.practiceID)
	theirs := seedInvoice(t, w.db, other.practiceID, other.contractID, "in_nm_theirs", invoiceStatusOpen, 100, time.Now())
	elsewhere := seedInvoice(t, w.db, w.me.practiceID, seedSignedContract(t, w.db, second), "in_nm_second", invoiceStatusOpen, 100, time.Now())

	for name, id := range map[string]string{"another Client's": theirs, "another Engagement's": elsewhere, "malformed": notAUUID} {
		if status, body := w.get(t, id); status != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404; body %s", name, status, body)
		}
	}
	if w.paymentIntentCalls() != 0 {
		t.Fatalf("an Invoice that is not hers reached Stripe: %+v", w.stripe.CreatePaymentIntentCalls)
	}
}

func TestClientGetPayment_RefusesWhileThePracticeCannotTakeACard(t *testing.T) {
	w := newPayWorld(t, "pay-nocard")
	if _, err := w.db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET stripe_connect_card_payments_status = 'restricted' WHERE id = $1`, w.me.practiceID); err != nil {
		t.Fatalf("restrict card payments: %v", err)
	}
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_nc", invoiceStatusOpen, 100, time.Now())

	status, body := w.get(t, invoiceID)
	if status != http.StatusConflict || !strings.Contains(body, "cannot take this payment yet") ||
		!strings.Contains(body, `"code":"CARD_PAYMENTS_NOT_SET_UP"`) {
		t.Fatalf("status %d body %s, want 409 naming the Practice under its own code", status, body)
	}
	if w.paymentIntentCalls() != 0 {
		t.Fatal("a Practice that cannot take a card reached Stripe")
	}
}

// TestClientGetPayment_RefusesWithNoPublishableKey: a deployment that has
// not been given the key hands a browser nothing, and never reaches Stripe.
func TestClientGetPayment_RefusesWithNoPublishableKey(t *testing.T) {
	w := newPayWorld(t, "pay-nokey")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_nk", invoiceStatusOpen, 100, time.Now())
	srv := newClientMoneyServerKeyed(t, w.db, w.stripe, "")

	status, body := getPortal(t, srv, w.session, clientPaymentPath(w.me.engagementID, invoiceID))
	if status != http.StatusConflict || strings.Contains(body, "clientSecret") ||
		!strings.Contains(body, `"code":"FAILED_PRECONDITION"`) {
		t.Fatalf("status %d body %s, want a 409, the generic code, and no secret", status, body)
	}
	if w.paymentIntentCalls() != 0 {
		t.Fatal("a deployment with no publishable key reached Stripe")
	}
}

func TestClientGetPayment_AStripeFailureIsARetryableRefusalNotACredential(t *testing.T) {
	w := newPayWorld(t, "pay-stripe-down")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 100, time.Now())
	w.stripe.CreatePaymentIntentErr = errors.New("stripe: boom")

	status, body := w.get(t, invoiceID)
	if status != http.StatusBadGateway || !strings.Contains(body, "Try again") {
		t.Fatalf("status %d body %s, want 502 and a retry sentence", status, body)
	}
	if strings.Contains(body, "boom") || strings.Contains(body, "clientSecret") {
		t.Fatalf("body leaks the failure or a secret: %s", body)
	}
}

// TestClientGetPayment_RefusesAStaffSession: the gate is her own portal
// access, never a Staff role, Owner included.
func TestClientGetPayment_RefusesAStaffSession(t *testing.T) {
	e := newEnv(t, connected())
	engagementID, contractID := e.contractWithStatus("signed")
	invoiceID := seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_sg2", invoiceStatusOpen, 100, time.Now())

	body := reqtest.ExpectBody(t, http.MethodGet, e.URL(clientPaymentPath(engagementID, invoiceID)), http.StatusUnauthorized, e.SignedIn)
	if strings.Contains(string(body), "clientSecret") {
		t.Fatalf("Staff session read a pay secret: %s", body)
	}
}

// TestClientGetPayment_IsRateLimitedAsAHeavyEndpoint: every call reaches
// Stripe, so one session is capped (docs/api-design.md section 6).
func TestClientGetPayment_IsRateLimitedAsAHeavyEndpoint(t *testing.T) {
	w := newPayWorld(t, "pay-limit")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 100, time.Now())

	var last int
	for range 31 {
		last, _ = w.get(t, invoiceID)
	}
	if last != http.StatusTooManyRequests {
		t.Fatalf("31st call status = %d, want 429", last)
	}
	if got := w.paymentIntentCalls(); got != 30 {
		t.Fatalf("stripe was called %d times, want 30: the refused call must not reach it", got)
	}
}

// TestClientGetPayment_AFailureRetrievingTheStoredPaymentIntentIsARetryableRefusal
// is the same refusal on the visit that reuses the Invoice's PaymentIntent.
func TestClientGetPayment_AFailureRetrievingTheStoredPaymentIntentIsARetryableRefusal(t *testing.T) {
	w := newPayWorld(t, "pay-retrieve-down")
	invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "pi_stored", invoiceStatusOpen, 100, time.Now())
	w.stripe.RetrievePaymentIntentErr = errors.New("stripe: boom")

	status, body := w.get(t, invoiceID)
	if status != http.StatusBadGateway || !strings.Contains(body, "Try again") || strings.Contains(body, "boom") {
		t.Fatalf("status %d body %s, want 502 and a retry sentence", status, body)
	}
}
