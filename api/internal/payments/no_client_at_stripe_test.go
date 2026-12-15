package payments_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	methodCreatePaymentIntent = "CreatePaymentIntent"
	walkAccount               = "acct_1"

	walkClientName  = "Marguerite Okafor-Lindqvist"
	walkClientEmail = "marguerite.lindqvist@example.org"
	walkLineText    = "Postpartum doula support, twelve visits"
	walkPortalUID   = "no-client-at-stripe"

	// retiredLineDescription is what every Invoice's one line used to say
	// to Stripe before a Client's payment left Stripe Invoicing.
	retiredLineDescription = "Professional services"
)

// stripeNamesNoClient is the bar every Client-payment path holds (#3428,
// ADR-0076): nothing about a Client is at Stripe. It reports every recorded
// call that creates or reads a Customer, an Invoice, an invoice item or a
// credit note, every call outside the four a PaymentIntent and a Refund
// need, and every call carrying the Client's name, email or the Contract's
// line description in any argument.
func stripeNamesNoClient(calls []payments.FakeCall, secrets ...string) []string {
	var problems []string
	for _, call := range calls {
		for _, forbidden := range []string{"Customer", "Invoice", "CreditNote", "Redaction", "OutOfBand", "Claim", "Payer", "Remittance", "Eligibility"} {
			if strings.Contains(call.Method, forbidden) {
				problems = append(problems, fmt.Sprintf("%s: a %s call", call.Method, strings.ToLower(forbidden)))
			}
		}
		for _, arg := range call.Args {
			text := strings.ToLower(fmt.Sprintf("%+v", arg))
			for _, secret := range secrets {
				if strings.Contains(text, strings.ToLower(secret)) {
					problems = append(problems, fmt.Sprintf("%s: argument %q contains %q", call.Method, text, secret))
				}
			}
		}
	}
	return problems
}

// TestStripeNamesNoClient_CatchesWhatItIsFor proves the check bites on its
// own: a Customer call, an Invoice call, a credit note and a Client's name
// or email in any argument are each reported, and a PaymentIntent call
// with nothing about a Client in it is not.
func TestStripeNamesNoClient_CatchesWhatItIsFor(t *testing.T) {
	secrets := []string{walkClientName, walkClientEmail, walkLineText, retiredLineDescription}
	clean := payments.FakeCall{Method: methodCreatePaymentIntent, Args: []any{walkAccount, int64(5000), "usd", "invoice-1-0"}}
	if problems := stripeNamesNoClient([]payments.FakeCall{clean}, secrets...); len(problems) != 0 {
		t.Fatalf("problems = %v, want none for a PaymentIntent that names nobody", problems)
	}
	for name, call := range map[string]payments.FakeCall{
		"a Customer call":          {Method: "CreateCustomer", Args: []any{walkAccount}},
		"an Invoice call":          {Method: "FinalizeInvoice", Args: []any{walkAccount, "in_1"}},
		"an invoice item call":     {Method: "CreateInvoiceItem"},
		"a credit note call":       {Method: "IssueRefundCreditNote"},
		"the Client's name":        {Method: methodCreatePaymentIntent, Args: []any{walkAccount, walkClientName}},
		"the Client's email":       {Method: "CreateRefund", Args: []any{walkAccount, "pi_1", int64(1), walkClientEmail}},
		"the Contract's line text": {Method: "CancelPaymentIntent", Args: []any{walkAccount, walkLineText}},
	} {
		if problems := stripeNamesNoClient([]payments.FakeCall{call}, secrets...); len(problems) == 0 {
			t.Errorf("%s was not reported", name)
		}
	}
}

// walkClient is the port the walk drives every handler through: the fake
// records every call, and the two webhook verifications are the real ones,
// so a genuinely signed event reaches the Connect webhook.
type walkClient struct {
	*payments.FakeClient
	signature *payments.StripeAPIClient
}

func (c walkClient) VerifyWebhookSignature(payload []byte, sigHeader, secret string) (payments.WebhookEvent, error) {
	return c.signature.VerifyWebhookSignature(payload, sigHeader, secret) //nolint:wrapcheck // a test double handing the real verifier answer through
}

func (c walkClient) ParseAccountEvent(payload []byte, sigHeader, secret string) (payments.AccountEvent, error) {
	return c.signature.ParseAccountEvent(payload, sigHeader, secret) //nolint:wrapcheck // a test double handing the real parser answer through
}

// walkPaths is a Practice, one Client with a name, an email and a Contract
// whose prose names its service, and the one fake Stripe every path talks
// to, with a Staff session, a portal session for her and the Connect
// webhook.
type walkPaths struct {
	e            *env
	fake         *payments.FakeClient
	engagementID string
	portalURL    string
	session      string
	hook         *httptest.Server
}

func newWalkPaths(t *testing.T, mode payments.BillingMode) walkPaths {
	t.Helper()
	fake := payments.NewFakeClient()
	opts := []envOption{withStripe(fake)}
	if mode == payments.BillingModeStripe {
		opts = append(opts, connected())
	} else {
		opts = append(opts, withBillingMode(mode))
	}
	e := newEnv(t, opts...)
	engagementID, contractID := e.signedContract(fixture.NewClient(fixture.ClientName(walkClientName), fixture.ClientEmail(walkClientEmail)))
	e.Exec(`UPDATE contracts SET prose = $1 WHERE id = $2`, walkLineText, contractID)
	testdb.SeedPortalUser(t, e.DB, testdb.PortalUID(walkPortalUID), clientOfEngagement(t, e.DB, engagementID))

	portal := newClientMoneyServerWith(t, e.DB, walkClient{fake, plainStripe()})
	hook := e.connectHook(walkClient{fake, plainStripe()})
	return walkPaths{
		e: e, fake: fake, engagementID: engagementID,
		portalURL: portal.URL, session: portalSession(t, e.DB, walkPortalUID), hook: hook,
	}
}

func plainStripe() *payments.StripeAPIClient {
	return payments.NewStripeAPIClient("sk_test_unused", "https://app.test")
}

func (w walkPaths) openPayScreen(t *testing.T, invoiceID string) {
	t.Helper()
	resp := reqtest.Get(t, w.portalURL+clientPaymentPath(w.engagementID, invoiceID), reqtest.Session(w.session))
	_ = resp.Body.Close()
}

func (w walkPaths) payScreenStatus(t *testing.T, invoiceID string) int {
	t.Helper()
	resp := reqtest.Get(t, w.portalURL+clientPaymentPath(w.engagementID, invoiceID), reqtest.Session(w.session))
	_ = resp.Body.Close()
	return resp.StatusCode
}

func (w walkPaths) post(t *testing.T, path string) {
	t.Helper()
	w.e.expect(http.MethodPost, path, http.StatusOK, reqtest.RawJSON([]byte("{}")))
}

func (w walkPaths) deliver(t *testing.T, payload []byte) {
	t.Helper()
	deliverConnect(t, w.hook, payload)
}

// requireNoClientAtStripe fails when any call recorded so far puts a Client
// at Stripe, naming every offender.
func (w walkPaths) requireNoClientAtStripe(t *testing.T) {
	t.Helper()
	calls := w.fake.CallLog()
	if len(calls) == 0 {
		t.Fatal("no Stripe call was recorded, so the walk proved nothing")
	}
	problems := stripeNamesNoClient(calls, walkClientName, walkClientEmail, walkLineText, retiredLineDescription)
	if len(problems) > 0 {
		t.Fatalf("a Client is at Stripe:\n%s", strings.Join(problems, "\n"))
	}
}

func (w walkPaths) cardPaymentID(t *testing.T, invoiceID string) string {
	t.Helper()
	return testdb.Scalar[string](t, w.e.DB.Admin, `SELECT id FROM payments WHERE invoice_id = $1 AND kind = 'stripe'`, invoiceID)
}

func calledMethods(calls []payments.FakeCall) []string {
	var methods []string
	for _, call := range calls {
		if !slices.Contains(methods, call.Method) {
			methods = append(methods, call.Method)
		}
	}
	slices.Sort(methods)
	return methods
}

// TestNoClientAtStripe_EveryCardPaymentPath walks every path a Client's
// payment takes through a Practice that takes cards: raising, opening the
// pay screen twice, a failed, a processing and a succeeded card payment, a
// Refund from DoulaCloud, a Refund made in Stripe's Dashboard, and an
// Invoice recorded by hand, voided and written off after its PaymentIntent
// was made. Every call to Stripe is recorded, and none may be about a
// Customer, an Invoice, an invoice item or a credit note, or carry the
// Client's name, email or the Contract's line description.
func TestNoClientAtStripe_EveryCardPaymentPath(t *testing.T) {
	w := newWalkPaths(t, payments.BillingModeStripe)
	e := w.e

	paid := e.raiseFor(w.engagementID, 5000).ID
	w.openPayScreen(t, paid)
	w.openPayScreen(t, paid)
	pi := storedPaymentIntentID(t, e.DB, paid).String
	if pi == "" {
		t.Fatal("opening the pay screen stored no PaymentIntent")
	}
	w.deliver(t, paymentFailedPayload(t, "evt_walk_failed", e.AccountID, pi, "card"))
	w.fake.PaymentIntents = map[string]payments.PaymentIntent{pi: {ID: pi, Status: paymentIntentStatusProcessing, PaymentMethodType: methodUSBankAccount}}
	w.deliver(t, paymentIntentProcessingPayload(t, "evt_walk_processing", e.AccountID, pi))
	w.deliver(t, paymentSucceededPayload(t, "evt_walk_succeeded", e.AccountID, pi))
	if status := invoiceStatusFor(t, e.DB, paid); status != invoiceStatusPaid {
		t.Fatalf("card-paid invoice status = %q, want %q", status, invoiceStatusPaid)
	}

	paymentID := w.cardPaymentID(t, paid)
	e.refund(paid, paymentID, payments.RefundPaymentRequest{AmountCents: 1000})
	w.deliver(t, refundPayload(t, "evt_walk_dashboard_refund", e.AccountID, "re_walk_dashboard", pi, statusSucceeded, 500))

	voided := e.raiseFor(w.engagementID, 3000).ID
	w.openPayScreen(t, voided)
	w.post(t, invoiceActionPath(voided, "void"))

	writtenOff := e.raiseFor(w.engagementID, 3000).ID
	w.openPayScreen(t, writtenOff)
	w.post(t, invoiceActionPath(writtenOff, "write-off"))

	byHand := e.raiseFor(w.engagementID, 3000).ID
	w.openPayScreen(t, byHand)
	handPayment := e.record(byHand)
	e.reverse(byHand, handPayment, "recorded against the wrong invoice")
	if status := w.payScreenStatus(t, byHand); status != http.StatusOK {
		t.Fatalf("pay screen after the by-hand Payment was reversed = %d, want %d", status, http.StatusOK)
	}
	if got := storedPaymentIntentID(t, e.DB, byHand).String; got == "" || got != "pi_fake_invoice-"+byHand+"-1" {
		t.Fatalf("stored PaymentIntent after the reversal = %q, want a new one", got)
	}

	w.requireNoClientAtStripe(t)
	for _, want := range []string{"CancelPaymentIntent", methodCreatePaymentIntent, "CreateRefund", "RetrievePaymentIntent"} {
		if !slices.Contains(calledMethods(w.fake.CallLog()), want) {
			t.Errorf("the walk never reached %s, calls: %v", want, calledMethods(w.fake.CallLog()))
		}
	}
}

// TestNoClientAtStripe_EveryByHandPath walks the same paths for a Practice
// that bills by hand, where nothing reaches Stripe at all: raising, the pay
// screen's refusal, a recorded Payment, its reversal and a Refund, a void
// and a write-off.
func TestNoClientAtStripe_EveryByHandPath(t *testing.T) {
	w := newWalkPaths(t, payments.BillingModeByHand)
	e := w.e

	paid := e.raiseFor(w.engagementID, 5000).ID
	w.openPayScreen(t, paid)
	w.openPayScreen(t, paid)
	e.reverse(paid, e.record(paid), "recorded against the wrong invoice")
	refunded := e.raiseFor(w.engagementID, 3000).ID
	e.refund(refunded, e.record(refunded), checkRefund(1000))

	voided := e.raiseFor(w.engagementID, 3000).ID
	w.post(t, invoiceActionPath(voided, "void"))
	writtenOff := e.raiseFor(w.engagementID, 3000).ID
	w.post(t, invoiceActionPath(writtenOff, "write-off"))

	if calls := w.fake.CallLog(); len(calls) != 0 {
		t.Fatalf("a Practice that bills by hand made Stripe calls: %v", calls)
	}
}
