package contracts_test

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	voidAccount       = "acct_void"
	voidWebhookSecret = "whsec_test_secret" //nolint:gosec // G101: a test value, not a secret

	invoiceOpen, invoicePaid, invoiceVoid = "open", "paid", "void"

	holdInvoices = `SELECT 1 FROM invoices WHERE contract_id IN (SELECT id FROM contracts WHERE engagement_id = $1) FOR UPDATE`
)

// signedWithInvoices is a Signed Contract with an open $50 Invoice for each
// reference, due a day apart in the order given.
func (e *raceEnv) signedWithInvoices(references ...string) (contractID string, ids []string) {
	e.T.Helper()
	contractID, _ = seedSignedContract(e.T, e.DB, e.Engagement.ID)
	for i, reference := range references {
		ids = append(ids, e.seedInvoice(contractID, reference, i))
	}
	return contractID, ids
}

func (e *env) seedInvoice(contractID, reference string, dueAfterDays int) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 5000, 'usd', $3, timestamptz '2099-01-05 12:00:00-05' + $4 * interval '1 day', 'stripe') RETURNING id`,
		e.Practice.ID, contractID, reference, dueAfterDays)
}

// paidByCard makes invoiceID one a Client has started to pay by card.
func (e *raceEnv) paidByCard(invoiceID string) (paymentIntentID string) {
	e.T.Helper()
	paymentIntentID = "pi_" + invoiceID
	e.Exec(`UPDATE practices SET stripe_connect_account_id = $2 WHERE id = $1`, e.Practice.ID, voidAccount)
	e.Exec(`UPDATE invoices SET stripe_payment_intent_id = $2 WHERE id = $1`, invoiceID, paymentIntentID)
	return paymentIntentID
}

func choosing(ids ...string) reqtest.Option {
	return reqtest.JSON(contracts.VoidContractRequest{InvoiceIDs: ids})
}

func (e *raceEnv) voidsWith(as reqtest.Option, ids ...string) act {
	return e.act(http.MethodPost, e.voidURL(), as, choosing(ids...))
}

func (e *raceEnv) invoiceStatus(id string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT status::text FROM invoices WHERE id = $1`, id)
}

func (e *raceEnv) requireInvoice(id, want string) {
	e.T.Helper()
	if got := e.invoiceStatus(id); got != want {
		e.T.Errorf("Invoice %s = %q, want %q", id, got, want)
	}
}

func (e *raceEnv) requireNothingVoided(ids ...string) {
	e.T.Helper()
	e.requireStatus(statusSigned)
	e.requireActivity("contract_voided", 0)
	e.requireActivity("invoice_voided", 0)
	for _, id := range ids {
		e.requireInvoice(id, invoiceOpen)
	}
}

func references(invoices []contracts.ContractInvoice) []string {
	out := []string{}
	for _, inv := range invoices {
		out = append(out, inv.Reference)
	}
	return out
}

func requireReferences(t *testing.T, what string, invoices []contracts.ContractInvoice, want ...string) {
	t.Helper()
	if got := references(invoices); !slices.Equal(got, want) {
		t.Errorf("%s = %v, want %v", what, got, want)
	}
}

func readChanged(t *testing.T, got raceAnswer) contracts.InvoicesChangedConflict {
	t.Helper()
	var out contracts.InvoicesChangedResponse
	if err := json.Unmarshal(got.body, &out); err != nil {
		t.Fatalf("read %s: %v", got, err)
	}
	if got.status != http.StatusConflict || out.Code != apierr.CodeInvoicesChanged {
		t.Fatalf("answer = %s, want 409 %s", got, apierr.CodeInvoicesChanged)
	}
	return out.Conflict
}

func TestGetContract_ListsTheOpenInvoicesAVoidAsksAbout(t *testing.T) {
	e := newRaceEnv(t)
	contractID, ids := e.signedWithInvoices("INV-0001", "INV-0002", "INV-0003")
	e.Exec(`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1`, ids[0])
	e.paidByCard(ids[2])
	e.Exec(`UPDATE invoices SET payment_processing_since = now() WHERE id = $1`, ids[2])

	want := []contracts.ContractInvoice{
		{ID: ids[1], Reference: "INV-0002", Status: invoiceOpen, AmountCents: 5000, DueOn: "2099-01-06"},
		{ID: ids[2], Reference: "INV-0003", Status: invoiceOpen, AmountCents: 5000, DueOn: "2099-01-07", PaymentProcessing: true},
	}
	for who, as := range map[string]reqtest.Option{"an Owner": e.SignedIn, "an Admin": e.as} {
		if got := reqtest.Expect[contracts.ContractResponse](t, http.MethodGet, e.contractURL(""), http.StatusOK, as).OpenInvoices; !slices.Equal(got, want) {
			t.Errorf("%s reads %+v, want %+v", who, got, want)
		}
	}
	doula := e.As(e.Colleague(fixture.Doula()))
	if got := reqtest.Expect[contracts.ContractResponse](t, http.MethodGet, e.contractURL(""), http.StatusOK, doula).OpenInvoices; got != nil {
		t.Errorf("a Doula, who cannot void, reads %+v", got)
	}
	voidContractRow(t, e.DB, contractID)
	if got := e.contract().OpenInvoices; got != nil {
		t.Errorf("a voided Contract lists %+v", got)
	}
}

func TestVoid_WithSomeOfItsInvoices(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001", "INV-0002", "INV-0003")

	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, e.SignedIn, choosing(ids[2], ids[0], ids[0]))

	e.requireStatus(statusVoided)
	e.requireActivity("contract_voided", 1)
	e.requireActivity("invoice_voided", 2)
	for _, id := range []string{ids[0], ids[2]} {
		e.requireInvoice(id, invoiceVoid)
		if n := testdb.Scalar[int](t, e.DB.Admin,
			`SELECT count(*) FROM activity WHERE action = 'invoice_voided' AND actor_staff_id = $1 AND subject_id = $2 AND diff ->> 'invoiceId' = $3`,
			e.Staff.ID, e.Engagement.ID, id); n != 1 {
			t.Errorf("invoice_voided entries about %s by the person who voided it = %d, want 1", id, n)
		}
	}
	e.requireInvoice(ids[1], invoiceOpen)
	for _, table := range []string{"contract_notice_outbox", "invoice_notice_outbox"} {
		if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM `+table); n != 0 {
			t.Errorf("%s rows = %d, want the Client told nothing, as for an Invoice voided by hand", table, n)
		}
	}
	record := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.PracticeURL("/clients/"+e.Engagement.Client.ID), http.StatusOK, e.SignedIn)
	if record.Owed == nil || record.Owed.Cents != 5000 {
		t.Errorf("the Client owes %+v, want the 5000 left unticked", record.Owed)
	}
	engagement := reqtest.Expect[payments.ListInvoicesResponse](t, http.MethodGet, e.contractURL("/invoices"), http.StatusOK, e.SignedIn)
	if engagement.Owed == nil || engagement.Owed.OwedCents != 5000 || engagement.Owed.OpenCount != 1 {
		t.Errorf("the Engagement owes %+v, want 5000 over 1", engagement.Owed)
	}
}

func TestVoid_ThatNamesNoInvoiceLeavesEachOwed(t *testing.T) {
	for name, body := range map[string][]reqtest.Option{
		"no body":    nil,
		"empty body": {reqtest.RawJSON([]byte(`{}`))},
		"empty list": {reqtest.RawJSON([]byte(`{"invoiceIds":[]}`))},
	} {
		t.Run(name, func(t *testing.T) {
			e := newRaceEnv(t)
			_, ids := e.signedWithInvoices("INV-0001")

			reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, append(body, e.SignedIn)...)

			e.requireStatus(statusVoided)
			e.requireInvoice(ids[0], invoiceOpen)
			e.requireActivity("invoice_voided", 0)
		})
	}
}

// TestVoid_RefusedForAnInvoiceThatChanged chooses three, the last of which can
// no longer be voided, and proves that none of the act is kept.
func TestVoid_RefusedForAnInvoiceThatChanged(t *testing.T) {
	for _, tc := range []struct {
		name       string
		change     func(e *raceEnv, id string)
		wantStatus string
		onItsWay   bool
	}{
		{"paid", func(e *raceEnv, id string) {
			e.Exec(`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1`, id)
		}, invoicePaid, false},
		{"voided by hand", func(e *raceEnv, id string) { e.Exec(`UPDATE invoices SET status = 'void' WHERE id = $1`, id) }, invoiceVoid, false},
		{"written off", func(e *raceEnv, id string) { e.Exec(`UPDATE invoices SET status = 'uncollectible' WHERE id = $1`, id) }, "uncollectible", false},
		{"a payment on its way", func(e *raceEnv, id string) {
			e.Exec(`UPDATE invoices SET payment_processing_since = now() WHERE id = $1`, id)
		}, invoiceOpen, true},
		{"a payment on its way that only Stripe knows of", func(e *raceEnv, id string) {
			pi := e.paidByCard(id)
			e.stripe.PaymentIntents = map[string]payments.PaymentIntent{pi: {ID: pi, Status: "processing"}}
		}, invoiceOpen, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			_, ids := e.signedWithInvoices("INV-0001", "INV-0002", "INV-0003")
			slices.Sort(ids)
			last := ids[2]
			tc.change(e, last)

			conflict := readChanged(t, e.voidsWith(e.SignedIn, ids...)())

			if len(conflict.Changed) != 1 || conflict.Changed[0].ID != last ||
				string(conflict.Changed[0].Status) != tc.wantStatus || conflict.Changed[0].PaymentProcessing != tc.onItsWay {
				t.Errorf("changed = %+v, want only %s, %s, on its way %t", conflict.Changed, last, tc.wantStatus, tc.onItsWay)
			}
			wantOpen := 2
			if tc.onItsWay {
				wantOpen = 3
			}
			if len(conflict.OpenInvoices) != wantOpen {
				t.Errorf("open Invoices to choose from = %v, want %d", references(conflict.OpenInvoices), wantOpen)
			}
			for _, inv := range conflict.OpenInvoices {
				if inv.PaymentProcessing != (inv.ID == last) {
					t.Errorf("%s on its way = %t", inv.Reference, inv.PaymentProcessing)
				}
			}
			e.requireNothingVoided(ids[0], ids[1])
			e.requireInvoice(last, tc.wantStatus)
		})
	}
}

func TestVoid_NamesEveryInvoiceThatChangedBeforeItAsksStripe(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001", "INV-0002", "INV-0003")
	e.paidByCard(ids[0])
	e.Exec(`UPDATE invoices SET status = 'void' WHERE id IN ($1, $2)`, ids[1], ids[2])

	conflict := readChanged(t, e.voidsWith(e.SignedIn, ids...)())

	requireReferences(t, "changed", conflict.Changed, "INV-0002", "INV-0003")
	requireReferences(t, "open", conflict.OpenInvoices, "INV-0001")
	if calls := e.stripe.CallLog(); len(calls) != 0 {
		t.Errorf("Stripe calls = %+v, want none", calls)
	}
	e.requireNothingVoided(ids[0])
}

// TestVoid_StripeOutOfReachPartWay cancels the first card payment and then
// loses Stripe. Nothing is voided, and the same choice goes through later.
func TestVoid_StripeOutOfReachPartWay(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001", "INV-0002")
	slices.Sort(ids)
	first, second := e.paidByCard(ids[0]), e.paidByCard(ids[1])
	e.stripe.PaymentIntents = map[string]payments.PaymentIntent{first: {ID: first, Status: "requires_action"}}
	e.losingStripeAfterACancel()

	out := apierrtest.Expect(t, http.MethodPost, e.voidURL(), http.StatusBadGateway, e.SignedIn, choosing(ids...))

	if out.Message != payments.MsgCardPaymentUnreachable {
		t.Errorf("message = %q, want %q", out.Message, payments.MsgCardPaymentUnreachable)
	}
	e.requireNothingVoided(ids...)
	if stored := testdb.Scalar[sql.NullString](t, e.DB.Admin, `SELECT stripe_payment_intent_id FROM invoices WHERE id = $1`, ids[0]); stored.String != first {
		t.Errorf("stored card payment = %+v, want %s, which the Client's next visit finds canceled and replaces", stored, first)
	}

	e.stripeLoss.down = false
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, e.SignedIn, choosing(ids...))

	e.requireInvoice(ids[0], invoiceVoid)
	e.requireInvoice(ids[1], invoiceVoid)
	want := []payments.FakeCancelPaymentIntentCall{{AccountID: voidAccount, PaymentIntentID: first}, {AccountID: voidAccount, PaymentIntentID: second}}
	if !slices.Equal(e.stripe.CancelPaymentIntentCalls, want) {
		t.Errorf("canceled = %+v, want each card payment once", e.stripe.CancelPaymentIntentCalls)
	}
}

// stripeLoss is Stripe answering until it has canceled one card payment, and
// not after that while down.
type stripeLoss struct {
	*payments.FakeClient

	down bool
}

func (s *stripeLoss) RetrievePaymentIntent(ctx context.Context, accountID, paymentIntentID string) (payments.PaymentIntent, error) {
	if s.down && len(s.CancelPaymentIntentCalls) > 0 {
		return payments.PaymentIntent{}, errors.New("stripe down")
	}
	return s.FakeClient.RetrievePaymentIntent(ctx, accountID, paymentIntentID) //nolint:wrapcheck // the port's own answer
}

func (e *raceEnv) losingStripeAfterACancel() { e.stripeLoss.down = true }

func TestVoid_RefusesAnInvoiceThatIsNotOnTheContract(t *testing.T) {
	e := newRaceEnv(t)
	earlier, _ := seedPriorSignedContract(t, e.DB, e.Engagement.ID)
	onEarlier := e.seedInvoice(earlier, "INV-0001", 0)
	contractID, _ := seedSignedContract(t, e.DB, e.Engagement.ID)
	here := e.seedInvoice(contractID, "INV-0002", 0)

	for name, id := range map[string]string{"an earlier Contract's": onEarlier, "nobody's": uuid.NewString(), "not an id": "INV-0002"} {
		t.Run(name, func(t *testing.T) {
			out := apierrtest.Expect(t, http.MethodPost, e.voidURL(), http.StatusBadRequest, e.SignedIn, choosing(here, id))

			if out.Message != contracts.MsgInvoiceNotOnContract {
				t.Errorf("message = %q, want %q", out.Message, contracts.MsgInvoiceNotOnContract)
			}
			e.requireNothingVoided(here, onEarlier)
		})
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{"invoiceIds":7}`)))
	e.requireNothingVoided(here, onEarlier)
}

func TestVoid_WithInvoicesIsAnsweredOnceForOneKey(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001")
	again := e.act(http.MethodPost, e.voidURL(), e.SignedIn, choosing(ids...), reqtest.Header("Idempotency-Key", "one void"))

	first, second := again(), again()

	if first.status != http.StatusOK || second.status != http.StatusOK || string(first.body) != string(second.body) {
		t.Errorf("answers = %s and %s, want the first one twice", first, second)
	}
	e.requireActivity("contract_voided", 1)
	e.requireActivity("invoice_voided", 1)
}

func TestVoid_WithInvoicesByRole(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001")
	for name, opts := range map[string][]fixture.StaffOption{
		caseEmployedDoula: {fixture.Doula()},
		"contractor":      {fixture.Doula(), fixture.Contractor()},
	} {
		t.Run(name, func(t *testing.T) {
			reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusForbidden, e.As(e.Colleague(opts...)), choosing(ids...))
			e.requireNothingVoided(ids...)
		})
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, e.as, choosing(ids...))
	e.requireInvoice(ids[0], invoiceVoid)
}

// paysClient is the port the Connect webhook reads through: Stripe's real
// signature check, and no network.
type paysClient struct{ *payments.StripeAPIClient }

func (paysClient) RetrievePaymentIntent(_ context.Context, _, paymentIntentID string) (payments.PaymentIntent, error) {
	return payments.PaymentIntent{ID: paymentIntentID, PaymentMethodType: "card"}, nil
}

// paysByCard is Stripe reporting that the Client's card payment succeeded.
func (e *raceEnv) paysByCard(paymentIntentID string) act {
	e.T.Helper()
	srv := httptest.NewServer(payments.PostConnectWebhookHandler(e.DB.App,
		stripemode.Same[payments.Client](paysClient{payments.NewStripeAPIClient("sk_test_unused", "https://app.test")}),
		stripemode.Webhook{Secrets: stripemode.Same(voidWebhookSecret), Modes: stripemode.Same(stripemode.Test)}, tasknudge.NoOpEnqueuer{}))
	e.T.Cleanup(srv.Close)
	payload := fmt.Appendf(nil, `{"id": "evt_%[1]s", "object": "event", "type": "payment_intent.succeeded", "account": %[2]q,
		"data": {"object": {"id": %[1]q, "object": "payment_intent", "status": "succeeded", "amount_received": 5000}}}`, paymentIntentID, voidAccount)
	signed := stripe.GenerateTestSignedPayload(&stripe.UnsignedPayload{Payload: payload, Secret: voidWebhookSecret})
	return e.act(http.MethodPost, srv.URL, reqtest.Body("", payload), reqtest.Header("Stripe-Signature", signed.Header))
}

// TestVoid_AgainstEveryRivalForAnInvoice overlaps a Contract's void, two
// Invoices chosen, with each act that can take one of them first. Whichever
// comes second is refused, or, for money that arrived, records it to return.
func TestVoid_AgainstEveryRivalForAnInvoice(t *testing.T) {
	for _, tc := range []struct {
		name string
		// rival acts on the Invoice the void locks first, so the two queue on it.
		rival                func(e *raceEnv, id string) act
		wantFirst, wantAfter int
		leaves               string
		payments             int
	}{
		{"the Client pays by card", func(e *raceEnv, id string) act { return e.paysByCard(e.paidByCard(id)) }, http.StatusOK, http.StatusOK, invoicePaid, 1},
		{"a payment recorded by hand", func(e *raceEnv, id string) act {
			return e.act(http.MethodPost, e.PracticeURL("/invoices/"+id+"/payments"), e.as,
				reqtest.JSON(payments.RecordPaymentRequest{Method: payments.PaymentMethodCheck, PaidOn: "2026-01-05"}))
		}, http.StatusCreated, http.StatusConflict, invoicePaid, 0},
		{"another Staff member voids it", func(e *raceEnv, id string) act {
			return e.act(http.MethodPost, e.PracticeURL("/invoices/"+id+"/void"), e.as)
		}, http.StatusOK, http.StatusConflict, invoiceVoid, 0},
	} {
		setUp := func(t *testing.T) (*raceEnv, []string, act) {
			t.Helper()
			e := newRaceEnv(t)
			_, ids := e.signedWithInvoices("INV-0001", "INV-0002")
			slices.Sort(ids)
			return e, ids, tc.rival(e, ids[0])
		}
		t.Run(tc.name+" first", func(t *testing.T) {
			e, ids, rival := setUp(t)

			got := e.race(holdInvoices, rival, e.voidsWith(e.SignedIn, ids...))

			requireWon(t, got[0], tc.wantFirst)
			conflict := readChanged(t, got[1])
			if len(conflict.Changed) != 1 || conflict.Changed[0].ID != ids[0] || len(conflict.OpenInvoices) != 1 || conflict.OpenInvoices[0].ID != ids[1] {
				t.Errorf("conflict = %+v, want %s changed and %s open", conflict, ids[0], ids[1])
			}
			e.requireStatus(statusSigned)
			e.requireActivity("contract_voided", 0)
			e.requireInvoice(ids[0], tc.leaves)
			e.requireInvoice(ids[1], invoiceOpen)
		})
		t.Run(tc.name+" second", func(t *testing.T) {
			e, ids, rival := setUp(t)

			got := e.race(holdInvoices, e.voidsWith(e.SignedIn, ids...), rival)

			requireWon(t, got[0], http.StatusOK)
			if got[1].status != tc.wantAfter {
				t.Errorf("the rival = %s, want %d", got[1], tc.wantAfter)
			}
			e.requireStatus(statusVoided)
			e.requireInvoice(ids[0], invoiceVoid)
			e.requireInvoice(ids[1], invoiceVoid)
			e.requireActivity("invoice_voided", 2)
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM payments WHERE invoice_id = $1`, ids[0]); n != tc.payments {
				t.Errorf("payments on the voided Invoice = %d, want %d", n, tc.payments)
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'invoice_paid' AND (diff ->> 'refundDue')::boolean`); n != tc.payments {
				t.Errorf("payments marked to return = %d, want %d", n, tc.payments)
			}
		})
	}
}

func TestVoid_WithInvoicesTwiceAtOnce(t *testing.T) {
	e := newRaceEnv(t)
	_, ids := e.signedWithInvoices("INV-0001", "INV-0002")
	reversed := []string{ids[1], ids[0]}

	got := e.race(holdContract, e.voidsWith(e.SignedIn, ids...), e.voidsWith(e.as, reversed...))

	requireWon(t, got[0], http.StatusOK)
	requireRefused(t, got[1], e.voidsWith(e.as, reversed...))
	e.requireActivity("contract_voided", 1)
	e.requireActivity("invoice_voided", 2)
}
