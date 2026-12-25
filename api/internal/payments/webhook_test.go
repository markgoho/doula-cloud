package payments_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/webhookarrival"
)

// errRetrieveFailed stands in for any failure to reach Stripe.
var errRetrieveFailed = errors.New("stripe unreachable")

// wrongSecret signs a delivery the endpoint must reject.
const wrongSecret = webhookTestSecret + "_wrong"

const (
	stripeObjectEvent   = "event"
	stripeObjectV2Event = "v2.core.event"
	// requirementMCC is one real Stripe requirement path, used across
	// both the status-read and webhook-persist tests.
	requirementMCC                        = "configuration.merchant.mcc"
	stripeObjectAccount                   = "account"
	stripeObjectPaymentIntent             = "payment_intent"
	stripeEventTypeCapabilityStatus       = "v2.core.account[configuration.merchant].capability_status_updated"
	stripeEventTypeAccountCreated         = "v2.core.account.created"
	stripeEventTypePaymentIntentSucceeded = "payment_intent.succeeded"
	stripeEventTypePaymentIntentFailed    = "payment_intent.payment_failed"
	stripeEventTypePaymentIntentCanceled  = "payment_intent.canceled"
	stripeEventTypeUnhandled              = "customer.updated"
	stripeConnectWebhookSecret            = webhookTestSecret
	stripeAccountWebhookSecret            = webhookTestSecret
	objectKey                             = "object"
	typeKey                               = "type"
	dataKey                               = "data"
	accountKey                            = "account"
)

func newConnectWebhookServer(db *testdb.DB) *httptest.Server {
	return newConnectWebhookServerWith(db, plainClient())
}

// newConnectWebhookServerWith is newConnectWebhookServer with the Client
// chosen by the caller, for the handlers that ask Stripe for the
// PaymentIntent as it is now (payment_intent.processing) as well as verify
// the signature.
func newConnectWebhookServerWith(db *testdb.DB, client payments.Client) *httptest.Server {
	return newConnectWebhookServerWithEnqueuer(db, client, &tasknudge.FakeEnqueuer{})
}

// newConnectWebhookServerWithEnqueuer is newConnectWebhookServerWith with
// the tasknudge.Enqueuer also chosen by the caller -- ADR-0013's tests
// use this to inject a FakeEnqueuer configured to fail.
func newConnectWebhookServerWithEnqueuer(db *testdb.DB, client payments.Client, enq tasknudge.Enqueuer) *httptest.Server {
	mux := http.NewServeMux()
	mux.Handle("POST /stripe/connect-webhook", webhookarrival.Record(db.App, webhookarrival.StripeConnect,
		payments.PostConnectWebhookHandler(db.App, stripemode.Same[payments.Client](client), oneAccount(stripeConnectWebhookSecret), enq)))
	return httptest.NewServer(mux)
}

// plainClient is the Stripe port the Connect webhook tests deliver through:
// real signature verification, no network. Every PaymentIntent it looks up was
// paid by card.
func plainClient() payments.Client {
	return newProcessingClient(payments.PaymentIntent{PaymentMethodType: methodCard}, nil)
}

// connectHook mounts the Connect webhook on a server of its own, answering
// through client.
func (e *env) connectHook(client payments.Client) *httptest.Server {
	e.T.Helper()
	srv := newConnectWebhookServerWith(e.DB, client)
	e.T.Cleanup(srv.Close)
	return srv
}

// seedStripeInvoice seeds an Engagement at the Practice with an Invoice
// Stripe issued as stripeInvoiceID, in status.
func (e *env) seedStripeInvoice(stripeInvoiceID, status string, amountCents int64) (engagementID, invoiceID string) {
	e.T.Helper()
	engagementID, contractID := e.contractWithStatus("draft")
	return engagementID, seedInvoice(e.T, e.DB, e.Practice.ID, contractID, stripeInvoiceID, status, amountCents, time.Now())
}

// buildConnectEventPayload assembles a raw Stripe event envelope around
// dataObject, tagged with accountID as the event's top-level account
// field -- the same field every Connect event carries.
func buildConnectEventPayload(t *testing.T, eventID, eventType, accountID string, dataObject map[string]any) []byte {
	t.Helper()
	body := map[string]any{
		"id":       eventID,
		objectKey:  stripeObjectEvent,
		typeKey:    eventType,
		accountKey: accountID,
		dataKey:    map[string]any{objectKey: dataObject},
	}
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	return b
}

// accountEventPayload builds a raw v2 thin event notification. A thin
// notification carries no object at all -- only the header fields and a
// related_object pointing at what changed -- which is exactly why the
// handler has to fetch the account rather than read the payload.
func accountEventPayload(t *testing.T, eventID, eventType, accountID string) []byte {
	t.Helper()
	return accountEventPayloadAt(t, eventID, eventType, accountID, time.Now())
}

// accountEventPayloadAt is accountEventPayload with Stripe's own `created`
// time chosen by the caller, for the history tests (#1812) that assert the
// row keeps it.
func accountEventPayloadAt(t *testing.T, eventID, eventType, accountID string, created time.Time) []byte {
	t.Helper()
	body := map[string]any{
		"id": eventID,
		// A thin notification's object discriminator, not "event" --
		// stripe-go refuses to parse one as the other in either
		// direction (v2_events.go's EventNotificationFromJSON).
		objectKey: stripeObjectV2Event,
		typeKey:   eventType,
		"created": created.UTC().Format(time.RFC3339),
		"related_object": map[string]any{
			"id":    accountID,
			typeKey: "v2.core.account",
			"url":   "/v2/core/accounts/" + accountID,
		},
	}
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	return b
}

// capabilityStatusPayload builds the one thin event
// PostAccountWebhookHandler acts on.
func capabilityStatusPayload(t *testing.T, eventID, accountID string) []byte {
	t.Helper()
	return accountEventPayload(t, eventID, stripeEventTypeCapabilityStatus, accountID)
}

// otherConnectEventPayload builds a raw event of a type this endpoint
// does not handle at all (unlike the payment_intent.* events, which
// #3424 processes) -- proves a genuinely unhandled event type is
// acknowledged and dropped.
func otherConnectEventPayload(t *testing.T, eventID, accountID string) []byte {
	t.Helper()
	return buildConnectEventPayload(t, eventID, stripeEventTypeUnhandled, accountID, map[string]any{"id": "cus_test", objectKey: "customer"})
}

func postConnectWebhook(t *testing.T, srv *httptest.Server, payload []byte, signingSecret string) *http.Response {
	t.Helper()
	signed := stripe.GenerateTestSignedPayload(&stripe.UnsignedPayload{Payload: payload, Secret: signingSecret})

	resp := reqtest.Post(t, srv.URL+"/stripe/connect-webhook", reqtest.Body("", payload), reqtest.Header("Stripe-Signature", signed.Header))
	return resp
}

// connectState reads the persisted v2 Connect state directly via the
// superuser Admin connection, bypassing RLS. eventID is what makes a
// change traceable back to the delivery that caused it (the audit-trail
// expectation in CLAUDE.md).
func connectState(t *testing.T, db *testdb.DB, practiceID string) (cardPayments, payouts string, requirements []string, eventID sql.NullString) {
	t.Helper()
	// The text[] column comes back through array_to_json rather than
	// scanned directly: database/sql has no array type, so the shape a
	// plain Scan gets depends on the driver rather than on what was
	// stored. JSON is the same bytes on any of them.
	var requirementsJSON string
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT stripe_connect_card_payments_status, stripe_connect_payouts_status,
			array_to_json(stripe_connect_requirements_due)::text, stripe_connect_status_event_id
		FROM practices WHERE id = $1`, practiceID,
	).Scan(&cardPayments, &payouts, &requirementsJSON, &eventID); err != nil {
		t.Fatalf("query connect state: %v", err)
	}
	if err := json.Unmarshal([]byte(requirementsJSON), &requirements); err != nil {
		t.Fatalf("decode requirements array: %v", err)
	}
	return
}

// invoiceStatusAndPaidAt reads invoices.status/paid_at directly via the
// superuser Admin connection, bypassing RLS -- mirrors capabilities.
func invoiceStatusAndPaidAt(t *testing.T, db *testdb.DB, invoiceID string) (status string, paidAt *time.Time) {
	t.Helper()
	var paid sql.NullTime
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT status, paid_at FROM invoices WHERE id = $1`, invoiceID,
	).Scan(&status, &paid); err != nil {
		t.Fatalf("query invoice status: %v", err)
	}
	if paid.Valid {
		paidAt = &paid.Time
	}
	return status, paidAt
}

// paymentRow is what paymentsForInvoice reads back, for tests to assert
// against.
type paymentRow struct {
	stripePaymentReference string
	amountCents            int64
	paidAt                 time.Time
}

// paymentsForInvoice reads every payments row for invoiceID directly via
// the superuser Admin connection, bypassing RLS.
func paymentsForInvoice(t *testing.T, db *testdb.DB, invoiceID string) []paymentRow {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(),
		`SELECT stripe_payment_reference, amount_cents, paid_at FROM payments WHERE invoice_id = $1`, invoiceID,
	)
	if err != nil {
		t.Fatalf("query payments: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var out []paymentRow
	for rows.Next() {
		var p paymentRow
		if err := rows.Scan(&p.stripePaymentReference, &p.amountCents, &p.paidAt); err != nil {
			t.Fatalf("scan payment: %v", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate payments: %v", err)
	}
	return out
}

func seedConnectedPractice(t *testing.T, db *testdb.DB, name, accountID string) string {
	t.Helper()
	practiceID := testdb.SeedPractice(t, db, name)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET stripe_connect_account_id = $1 WHERE id = $2`, accountID, practiceID,
	); err != nil {
		t.Fatalf("seed connect account id: %v", err)
	}
	return practiceID
}

// accountFetchClient is the seam PostAccountWebhookHandler's tests need:
// real signature verification (the embedded StripeAPIClient's
// ParseAccountEvent, which is a pure computation) over a fake account
// fetch, because a thin event carries no state and the handler must go
// and get it. Embedding promotes every other Client method unchanged.
type accountFetchClient struct {
	*payments.StripeAPIClient
	status  payments.AccountStatus
	err     error
	fetched []string
}

func (c *accountFetchClient) RetrieveAccount(_ context.Context, accountID string) (payments.AccountStatus, error) {
	c.fetched = append(c.fetched, accountID)
	if c.err != nil {
		return payments.AccountStatus{}, c.err
	}
	return c.status, nil
}

// oneAccount is a webhook route while both kinds of Practice are on the Sandbox.
func oneAccount(secret string) stripemode.Webhook {
	return stripemode.Webhook{Secrets: stripemode.Same(secret), Modes: stripemode.Same(stripemode.Test)}
}

func newAccountWebhookServer(db *testdb.DB, client payments.Client) *httptest.Server {
	return newAccountWebhookServerWithEnqueuer(db, client, &tasknudge.FakeEnqueuer{})
}

// newAccountWebhookServerWithEnqueuer is newAccountWebhookServer with the
// tasknudge.Enqueuer also chosen by the caller, mirroring
// newConnectWebhookServerWithEnqueuer.
func newAccountWebhookServerWithEnqueuer(db *testdb.DB, client payments.Client, enq tasknudge.Enqueuer) *httptest.Server {
	mux := http.NewServeMux()
	mux.Handle("POST /stripe/account-webhook", webhookarrival.Record(db.App, webhookarrival.StripeAccount,
		payments.PostAccountWebhookHandler(db.App, stripemode.Same[payments.Client](client), oneAccount(stripeAccountWebhookSecret), enq)))
	return httptest.NewServer(mux)
}

func postAccountWebhook(t *testing.T, srv *httptest.Server, payload []byte, signingSecret string) *http.Response {
	t.Helper()
	signed := stripe.GenerateTestSignedPayload(&stripe.UnsignedPayload{Payload: payload, Secret: signingSecret})

	resp := reqtest.Post(t, srv.URL+"/stripe/account-webhook", reqtest.Body("", payload), reqtest.Header("Stripe-Signature", signed.Header))
	return resp
}

// activeAccountClient is the common fixture: a fully onboarded account
// with nothing outstanding.
func activeAccountClient() *accountFetchClient {
	return &accountFetchClient{
		StripeAPIClient: payments.NewStripeAPIClient("sk_test_unused", "https://app.test"),
		status: payments.AccountStatus{
			CardPayments:    payments.CapabilityActive,
			Payouts:         payments.CapabilityActive,
			RequirementsDue: []string{},
		},
	}
}

// accountHook mounts the account webhook on a server of its own, answering
// through client.
func (e *env) accountHook(client payments.Client) *httptest.Server {
	e.T.Helper()
	srv := newAccountWebhookServer(e.DB, client)
	e.T.Cleanup(srv.Close)
	return srv
}

// deliverAccount posts payload to the account webhook, signed with its
// secret, and requires the status want.
func deliverAccount(t *testing.T, srv *httptest.Server, payload []byte, want int) {
	t.Helper()
	deliverAccountSignedWith(t, srv, payload, stripeAccountWebhookSecret, want)
}

func deliverAccountSignedWith(t *testing.T, srv *httptest.Server, payload []byte, secret string, want int) {
	t.Helper()
	resp := postAccountWebhook(t, srv, payload, secret)
	_ = resp.Body.Close()
	if resp.StatusCode != want {
		t.Fatalf("status = %d, want %d", resp.StatusCode, want)
	}
}

// deliverConnectSignedWith posts payload to the Connect webhook, signed
// with secret, and requires the status want.
func deliverConnectSignedWith(t *testing.T, srv *httptest.Server, payload []byte, secret string, want int) {
	t.Helper()
	resp := postConnectWebhook(t, srv, payload, secret)
	_ = resp.Body.Close()
	if resp.StatusCode != want {
		t.Fatalf("status = %d, want %d", resp.StatusCode, want)
	}
}

// restrictedAccountClient is an account whose capabilities are restricted
// with the given requirements outstanding.
func restrictedAccountClient(due ...string) *accountFetchClient {
	client := activeAccountClient()
	client.status = payments.AccountStatus{
		CardPayments:    payments.CapabilityRestricted,
		Payouts:         payments.CapabilityRestricted,
		RequirementsDue: due,
	}
	return client
}

// TestPostAccountWebhookHandler_PersistsFetchedCapabilityStatuses proves
// the whole point of the thin-event path: the event says only that
// *something* changed, so the handler fetches the account and writes
// what Stripe actually reports, tagged with the event id that caused it.
func TestPostAccountWebhookHandler_PersistsFetchedCapabilityStatuses(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := activeAccountClient()

	deliverAccount(t, e.accountHook(client), capabilityStatusPayload(t, "evt_capability_once", e.AccountID), http.StatusOK)

	if len(client.fetched) != 1 || client.fetched[0] != e.AccountID {
		t.Fatalf("fetched = %v, want one retrieve of the account named in related_object", client.fetched)
	}
	cardPayments, payouts, requirements, eventID := connectState(t, e.DB, e.Practice.ID)
	if cardPayments != string(payments.CapabilityActive) || payouts != string(payments.CapabilityActive) {
		t.Fatalf("statuses = (%q, %q), want both active", cardPayments, payouts)
	}
	if len(requirements) != 0 {
		t.Fatalf("requirements = %v, want none outstanding", requirements)
	}
	if !eventID.Valid || eventID.String != "evt_capability_once" {
		t.Fatalf("event id = %+v, want the delivering event recorded for audit", eventID)
	}
}

// TestPostAccountWebhookHandler_PersistsOutstandingRequirements proves
// the replacement for v1's details_submitted: what is still owed, not
// merely that something is.
func TestPostAccountWebhookHandler_PersistsOutstandingRequirements(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := restrictedAccountClient(requirementMCC, "identity.business_details.registered_name")

	deliverAccount(t, e.accountHook(client), capabilityStatusPayload(t, "evt_requirements", e.AccountID), http.StatusOK)

	_, _, requirements, _ := connectState(t, e.DB, e.Practice.ID)
	if len(requirements) != 2 || requirements[0] != requirementMCC {
		t.Fatalf("requirements = %v, want both outstanding field paths in order", requirements)
	}
}

// payoutOutboxForPractice returns the status of every payout_outbox row
// for practiceID, oldest first, so a test can assert both how many
// episodes queued a row and what became of each.
func payoutOutboxForPractice(t *testing.T, db *testdb.DB, practiceID string) []string {
	t.Helper()
	statuses := testdb.Column[string](t, db.Admin, `SELECT status FROM payout_outbox WHERE practice_id = $1 ORDER BY created_at`, practiceID)
	return statuses
}

// TestPostAccountWebhookHandler_QueuesPayoutNotificationOnEmptyToNonEmptyTransition
// proves #343's trigger: a fresh account (requirements_due starts empty,
// 00034's column default) that gets its first non-empty requirements_due
// queues exactly one payout_outbox row.
func TestPostAccountWebhookHandler_QueuesPayoutNotificationOnEmptyToNonEmptyTransition(t *testing.T) {
	e := newEnv(t, connectAccountOnly())

	deliverAccount(t, e.accountHook(restrictedAccountClient(requirementMCC)), capabilityStatusPayload(t, "evt_payout_trigger", e.AccountID), http.StatusOK)

	statuses := payoutOutboxForPractice(t, e.DB, e.Practice.ID)
	if len(statuses) != 1 || statuses[0] != testPayoutStatusPending {
		t.Fatalf("payout_outbox rows = %v, want exactly one pending row", statuses)
	}
}

// TestPostAccountWebhookHandler_NoPayoutNotificationWhenRequirementsStayEmpty
// proves an event that reports nothing outstanding never queues a row.
func TestPostAccountWebhookHandler_NoPayoutNotificationWhenRequirementsStayEmpty(t *testing.T) {
	e := newEnv(t, connectAccountOnly())

	deliverAccount(t, e.accountHook(activeAccountClient()), capabilityStatusPayload(t, "evt_payout_no_trigger", e.AccountID), http.StatusOK)

	if statuses := payoutOutboxForPractice(t, e.DB, e.Practice.ID); len(statuses) != 0 {
		t.Fatalf("payout_outbox rows = %v, want none for an account with nothing outstanding", statuses)
	}
}

// TestPostAccountWebhookHandler_DoesNotRequeuePayoutNotificationWhileRequirementsStayOutstanding
// proves the episode discipline: a second delivery whose requirements_due
// is still non-empty (even a different set of fields) does not queue a
// second row while the first is still pending.
func TestPostAccountWebhookHandler_DoesNotRequeuePayoutNotificationWhileRequirementsStayOutstanding(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := restrictedAccountClient(requirementMCC)
	srv := e.accountHook(client)

	deliverAccount(t, srv, capabilityStatusPayload(t, "evt_payout_first", e.AccountID), http.StatusOK)
	client.status.RequirementsDue = []string{requirementMCC, testRequirementDOB}
	deliverAccount(t, srv, capabilityStatusPayload(t, "evt_payout_second", e.AccountID), http.StatusOK)

	if statuses := payoutOutboxForPractice(t, e.DB, e.Practice.ID); len(statuses) != 1 {
		t.Fatalf("payout_outbox rows = %v, want still exactly one row for the same open episode", statuses)
	}
}

// TestPostAccountWebhookHandler_RequeuesPayoutNotificationAfterEpisodeReopens
// proves re-arming: once the first episode's row has actually been sent
// (billing.Worker's job, simulated here) and requirements clear and then
// reappear, a second, independent row queues.
func TestPostAccountWebhookHandler_RequeuesPayoutNotificationAfterEpisodeReopens(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := restrictedAccountClient(requirementMCC)
	srv := e.accountHook(client)

	deliverAccount(t, srv, capabilityStatusPayload(t, "evt_payout_reopen_open", e.AccountID), http.StatusOK)
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`UPDATE payout_outbox SET status = 'sent', sent_at = now() WHERE practice_id = $1`, e.Practice.ID,
	); err != nil {
		t.Fatalf("simulate worker send: %v", err)
	}

	client.status.RequirementsDue = []string{}
	deliverAccount(t, srv, capabilityStatusPayload(t, "evt_payout_reopen_clear", e.AccountID), http.StatusOK)
	client.status.RequirementsDue = []string{requirementMCC}
	deliverAccount(t, srv, capabilityStatusPayload(t, "evt_payout_reopen_again", e.AccountID), http.StatusOK)

	statuses := payoutOutboxForPractice(t, e.DB, e.Practice.ID)
	if len(statuses) != 2 || statuses[0] != testPayoutStatusSent || statuses[1] != testPayoutStatusPending {
		t.Fatalf("payout_outbox rows = %v, want [sent pending] -- the first episode sent, a second queued after it reopened", statuses)
	}
}

// TestPostAccountWebhookHandler_ReplayDoesNotDoubleQueuePayoutNotification
// proves the general idempotency guarantee (claimEvent's alreadyProcessed
// short-circuit) covers this new write too: replaying the event that
// queued a row must not queue a second one.
func TestPostAccountWebhookHandler_ReplayDoesNotDoubleQueuePayoutNotification(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	srv := e.accountHook(restrictedAccountClient(requirementMCC))
	payload := capabilityStatusPayload(t, "evt_payout_replay", e.AccountID)

	deliverAccount(t, srv, payload, http.StatusOK)
	deliverAccount(t, srv, payload, http.StatusOK)

	if statuses := payoutOutboxForPractice(t, e.DB, e.Practice.ID); len(statuses) != 1 {
		t.Fatalf("payout_outbox rows = %v, want exactly one despite the replay", statuses)
	}
}

// TestPostAccountWebhookHandler_NilRequirementsPersistAsEmptyArray
// proves a Client implementation that leaves RequirementsDue nil does
// not violate the column's NOT NULL.
func TestPostAccountWebhookHandler_NilRequirementsPersistAsEmptyArray(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := activeAccountClient()
	client.status.RequirementsDue = nil

	deliverAccount(t, e.accountHook(client), capabilityStatusPayload(t, "evt_nil_reqs", e.AccountID), http.StatusOK)

	_, _, requirements, _ := connectState(t, e.DB, e.Practice.ID)
	if requirements == nil || len(requirements) != 0 {
		t.Fatalf("requirements = %v, want an empty array", requirements)
	}
}

// TestPostAccountWebhookHandler_ReplayedEventIsNoOp is the idempotency
// test: replaying the same Stripe event id must not re-apply anything.
func TestPostAccountWebhookHandler_ReplayedEventIsNoOp(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	srv := e.accountHook(activeAccountClient())
	payload := capabilityStatusPayload(t, "evt_account_replayed", e.AccountID)

	deliverAccount(t, srv, payload, http.StatusOK)
	// Move the row back behind what the event carried. A replay that
	// re-applied would flip it forward again.
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`UPDATE practices SET stripe_connect_card_payments_status = 'restricted' WHERE id = $1`, e.Practice.ID,
	); err != nil {
		t.Fatalf("reset status: %v", err)
	}
	deliverAccount(t, srv, payload, http.StatusOK)

	cardPayments, _, _, _ := connectState(t, e.DB, e.Practice.ID)
	if cardPayments != string(payments.CapabilityRestricted) {
		t.Fatalf("card_payments = %q after replay, want the reset value to stand", cardPayments)
	}
}

// TestPostAccountWebhookHandler_LeavesTheAccountAloneWhenItShould proves
// every delivery the account endpoint refuses or acknowledges without
// acting on leaves the Practice's default state standing, and reaches
// Stripe not at all (bar the one lookup that finds no Practice owns the
// account): an unsigned or wrongly-signed thin event, a
// validly-signed live event on test keys, an event for an account no
// Practice claims (dropped with a 200 -- Stripe retries indefinitely on
// anything else), the account events Stripe also sends (created,
// [identity].updated and the rest), a body past the bound, and the
// FakeClient double that other packages' route tests go through, whose
// zero-value AccountEvent has an empty type that must be dropped rather
// than mistaken for a capability update.
func TestPostAccountWebhookHandler_LeavesTheAccountAloneWhenItShould(t *testing.T) {
	cases := []struct {
		name    string
		payload func(accountID string) []byte
		signed  string
		client  payments.Client
		want    int
		// fetches is true where the handler asks Stripe about the account
		// before it finds that no Practice claims it.
		fetches bool
	}{
		{
			name:    "a wrong signature",
			payload: func(id string) []byte { return capabilityStatusPayload(t, "evt_account_bad_sig", id) },
			signed:  wrongSecret, want: http.StatusBadRequest,
		},
		{
			name:    "a live event on test keys",
			payload: func(id string) []byte { return asLive(t, capabilityStatusPayload(t, "evt_account_live", id)) },
			signed:  stripeAccountWebhookSecret, want: http.StatusBadRequest,
		},
		{
			name: "an account no Practice claims",
			payload: func(string) []byte {
				return capabilityStatusPayload(t, "evt_account_unrecognized", "acct_unrecognized")
			},
			signed: stripeAccountWebhookSecret, want: http.StatusOK, fetches: true,
		},
		{
			name: "an event type it does not handle",
			payload: func(id string) []byte {
				return accountEventPayload(t, "evt_account_created", stripeEventTypeAccountCreated, id)
			},
			signed: stripeAccountWebhookSecret, want: http.StatusOK,
		},
		{
			name:    "a body past the bound",
			payload: func(string) []byte { return bytes.Repeat([]byte("a"), (1<<20)+1) },
			signed:  stripeAccountWebhookSecret, want: http.StatusBadRequest,
		},
		{
			name:    "the FakeClient double",
			payload: func(id string) []byte { return capabilityStatusPayload(t, "evt_fake_client", id) },
			signed:  stripeAccountWebhookSecret, client: payments.NewFakeClient(), want: http.StatusOK,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			fetcher := activeAccountClient()
			client := tc.client
			if client == nil {
				client = fetcher
			}

			deliverAccountSignedWith(t, e.accountHook(client), tc.payload(e.AccountID), tc.signed, tc.want)

			if len(fetcher.fetched) != 0 && !tc.fetches {
				t.Fatalf("fetched = %v, want no Stripe call", fetcher.fetched)
			}
			cardPayments, _, _, _ := connectState(t, e.DB, e.Practice.ID)
			if cardPayments != string(payments.CapabilityUnsupported) {
				t.Fatalf("card_payments = %q, want the default to stand", cardPayments)
			}
		})
	}
}

// TestPostAccountWebhookHandler_RetrieveFailureReturns500 proves a
// failure to reach Stripe is a 500 and claims nothing, so Stripe's retry
// is not swallowed later as a replay.
func TestPostAccountWebhookHandler_RetrieveFailureReturns500(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	client := activeAccountClient()
	client.err = errRetrieveFailed
	srv := e.accountHook(client)
	payload := capabilityStatusPayload(t, "evt_retrieve_fail", e.AccountID)

	deliverAccount(t, srv, payload, http.StatusInternalServerError)

	// The retry succeeds, proving the failed delivery claimed no event id.
	client.err = nil
	deliverAccount(t, srv, payload, http.StatusOK)
	cardPayments, _, _, _ := connectState(t, e.DB, e.Practice.ID)
	if cardPayments != string(payments.CapabilityActive) {
		t.Fatalf("card_payments = %q after retry, want active", cardPayments)
	}
}

func TestPostConnectWebhookHandler_OversizedBodyRejected(t *testing.T) {
	db := testdb.New(t)
	srv := newConnectWebhookServer(db)
	defer srv.Close()

	oversized := bytes.Repeat([]byte("a"), (1<<20)+1)
	resp := reqtest.Post(t, srv.URL+"/stripe/connect-webhook", reqtest.Body("", oversized), reqtest.Header("Stripe-Signature", "t=1,v1=deadbeef"))
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusBadRequest)
	}
}

// asLive marks a raw event payload as coming from the live account.
func asLive(t *testing.T, payload []byte) []byte {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(payload, &body); err != nil {
		t.Fatalf("unmarshal payload: %v", err)
	}
	body["livemode"] = true
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	return b
}

// paymentSucceededAmountCents is the amount every paymentSucceededPayload
// reports as received -- it matches every seedStripeInvoice call in this
// file's tests (5000), since no partial payment is modeled.
const paymentSucceededAmountCents = 5000

// paymentSucceededPayload builds a raw payment_intent.succeeded event body
// for the PaymentIntent paymentIntentID.
func paymentSucceededPayload(t *testing.T, eventID, accountID, paymentIntentID string) []byte {
	t.Helper()
	return buildConnectEventPayload(t, eventID, stripeEventTypePaymentIntentSucceeded, accountID, map[string]any{
		"id":              paymentIntentID,
		objectKey:         stripeObjectPaymentIntent,
		"amount_received": paymentSucceededAmountCents,
	})
}

// paymentFailedPayload builds a raw payment_intent.payment_failed event body
// whose last_payment_error names method, or names none when method is "".
func paymentFailedPayload(t *testing.T, eventID, accountID, paymentIntentID, method string) []byte {
	t.Helper()
	object := map[string]any{"id": paymentIntentID, objectKey: stripeObjectPaymentIntent}
	if method != "" {
		object["last_payment_error"] = map[string]any{"payment_method": map[string]any{"type": method}}
	}
	return buildConnectEventPayload(t, eventID, stripeEventTypePaymentIntentFailed, accountID, object)
}

// paymentCanceledPayload builds a raw payment_intent.canceled event body.
func paymentCanceledPayload(t *testing.T, eventID, accountID, paymentIntentID string) []byte {
	t.Helper()
	return buildConnectEventPayload(t, eventID, stripeEventTypePaymentIntentCanceled, accountID, map[string]any{
		"id": paymentIntentID, objectKey: stripeObjectPaymentIntent,
	})
}

// clientOfEngagement resolves the Client an Engagement is for.
func clientOfEngagement(t *testing.T, db *testdb.DB, engagementID string) string {
	t.Helper()
	return testdb.Scalar[string](t, db.Admin, `SELECT client_id FROM engagements WHERE id = $1`, engagementID)
}

// methodUSBankAccount is Stripe's payment method type for a US bank
// (ACH) debit.
const (
	methodCard          = "card"
	methodUSBankAccount = "us_bank_account"
)

const (
	statusSucceeded = "succeeded"
	statusCanceled  = "canceled"
	actorClient     = "client"
)

// activityRow is one activity row as a webhook test reads it back.
type activityRow struct {
	diff      map[string]any
	actorKind string
	clientID  sql.NullString
}

// activityRows reads every row of action recorded against engagementID,
// oldest first, through the superuser Admin connection.
func activityRows(t *testing.T, db *testdb.DB, action, engagementID string) []activityRow {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(),
		`SELECT diff, actor_kind::text, actor_client_id::text FROM activity WHERE action = $1 AND subject_id = $2 ORDER BY created_at`,
		action, engagementID)
	if err != nil {
		t.Fatalf("query activity: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var out []activityRow
	for rows.Next() {
		var raw []byte
		var row activityRow
		if err := rows.Scan(&raw, &row.actorKind, &row.clientID); err != nil {
			t.Fatalf("scan activity: %v", err)
		}
		row.diff = map[string]any{}
		if err := json.Unmarshal(raw, &row.diff); err != nil {
			t.Fatalf("unmarshal diff: %v", err)
		}
		if id, _ := row.diff["invoiceId"].(string); id == "" {
			t.Errorf("%s entry names no Invoice: %v", action, row.diff)
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate activity: %v", err)
	}
	return out
}

func storedPaymentIntentID(t *testing.T, db *testdb.DB, invoiceID string) sql.NullString {
	t.Helper()
	var id sql.NullString
	if err := db.Admin.QueryRowContext(t.Context(), `SELECT stripe_payment_intent_id FROM invoices WHERE id = $1`, invoiceID).Scan(&id); err != nil {
		t.Fatalf("read stored PaymentIntent: %v", err)
	}
	return id
}

func TestPostConnectWebhookHandler_RefusesWhatItCannotTrust(t *testing.T) {
	cases := []struct {
		name    string
		payload func(t *testing.T) []byte
		signed  string
		want    int
	}{
		{"a wrong signature", func(t *testing.T) []byte {
			return paymentFailedPayload(t, "evt_bad_sig", "acct_bad_sig", "pi_bad_sig", "")
		}, wrongSecret, http.StatusBadRequest},
		{"a payment_intent.succeeded whose amount is not a number", func(t *testing.T) []byte {
			return buildConnectEventPayload(t, "evt_succeeded_malformed", stripeEventTypePaymentIntentSucceeded, "acct_malformed",
				map[string]any{"id": "pi_malformed", "amount_received": notANumber})
		}, stripeConnectWebhookSecret, http.StatusInternalServerError},
		{"a payment_intent.payment_failed whose id is a number", func(t *testing.T) []byte {
			return buildConnectEventPayload(t, "evt_failed_malformed", stripeEventTypePaymentIntentFailed, "acct_malformed", map[string]any{"id": 12345})
		}, stripeConnectWebhookSecret, http.StatusInternalServerError},
		{"a payment_intent.canceled whose id is a number", func(t *testing.T) []byte {
			return buildConnectEventPayload(t, "evt_canceled_malformed", stripeEventTypePaymentIntentCanceled, "acct_malformed", map[string]any{"id": 12345})
		}, stripeConnectWebhookSecret, http.StatusInternalServerError},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			deliverConnectSignedWith(t, e.connectHook(plainClient()), tc.payload(t), tc.signed, tc.want)
		})
	}
}

func TestPostConnectWebhookHandler_AcknowledgesWhatItCannotApply(t *testing.T) {
	cases := []struct {
		name    string
		payload func(t *testing.T, accountID string) []byte
	}{
		{"an unhandled event type", func(t *testing.T, id string) []byte { return otherConnectEventPayload(t, "evt_other", id) }},
		{"a succeeded PaymentIntent no Invoice stores", func(t *testing.T, id string) []byte {
			return paymentSucceededPayload(t, "evt_unknown_pi", id, "pi_does_not_exist")
		}},
		{"a failed PaymentIntent no Invoice stores", func(t *testing.T, id string) []byte {
			return paymentFailedPayload(t, "evt_unknown_pi_failed", id, "pi_does_not_exist_failed", methodCard)
		}},
		{"a canceled PaymentIntent no Invoice stores", func(t *testing.T, id string) []byte {
			return paymentCanceledPayload(t, "evt_unknown_pi_canceled", id, "pi_does_not_exist_canceled")
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			deliverConnect(t, e.connectHook(plainClient()), tc.payload(t, e.AccountID))
		})
	}
}

func TestPostConnectWebhookHandler_LiveEventRefusedOnTestKeys(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	_, invoiceID := e.seedStripeInvoice("pi_live_test", invoiceStatusOpen, 5000)
	srv := e.connectHook(plainClient())

	payload := asLive(t, paymentSucceededPayload(t, "evt_live_pi", e.AccountID, "pi_live_test"))
	deliverConnectSignedWith(t, srv, payload, stripeConnectWebhookSecret, http.StatusBadRequest)

	if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != invoiceStatusOpen {
		t.Fatalf("invoice status = %q, want %q", status, invoiceStatusOpen)
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededRecordsACardPayment proves a
// validly-signed payment_intent.succeeded for an open Invoice records exactly
// one card Payment naming the PaymentIntent, moves the Invoice to paid,
// writes the invoice_paid Activity as the Client, and queues the Practice's
// "payment received" Notification (#3424).
func TestPostConnectWebhookHandler_PaymentSucceededRecordsACardPayment(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	engagementID, invoiceID := e.seedStripeInvoice("pi_paid_test", invoiceStatusOpen, 5000)
	srv := e.connectHook(plainClient())

	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_succeeded", e.AccountID, "pi_paid_test"))

	status, gotPaidAt := invoiceStatusAndPaidAt(t, e.DB, invoiceID)
	if status != invoiceStatusPaid || gotPaidAt == nil {
		t.Fatalf("invoice = (%q, paid_at %v), want paid with a paid_at", status, gotPaidAt)
	}
	rows := paymentsForInvoice(t, e.DB, invoiceID)
	if len(rows) != 1 {
		t.Fatalf("payments for invoice = %d, want exactly 1", len(rows))
	}
	if rows[0].stripePaymentReference != "pi_paid_test" || rows[0].amountCents != 5000 || !rows[0].paidAt.Equal(*gotPaidAt) {
		t.Fatalf("payment = %+v, want reference pi_paid_test, amount 5000, paid at %v", rows[0], gotPaidAt)
	}
	got := activityRows(t, e.DB, "invoice_paid", engagementID)
	if len(got) != 1 || got[0].actorKind != actorClient {
		t.Fatalf("invoice_paid rows = %+v, want one, by the Client", got)
	}
	if _, flagged := got[0].diff["refundDue"]; flagged {
		t.Fatalf("diff = %v, want no refundDue on an ordinary payment", got[0].diff)
	}
	outbox := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM payment_received_outbox pro JOIN payments p ON p.id = pro.payment_id WHERE p.invoice_id = $1`, invoiceID)
	if outbox != 1 {
		t.Fatalf("payment_received_outbox rows = %d, want 1", outbox)
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededStoresOnlyAMethodItKnows is
// #3980: a Superbill prints the method from this value, so one Stripe does not
// name, or names as something the pay page never offers, is stored as nothing,
// and the money is recorded whatever the lookup answers.
func TestPostConnectWebhookHandler_PaymentSucceededStoresOnlyAMethodItKnows(t *testing.T) {
	for name, tc := range map[string]struct {
		used string
		err  error
		want string
	}{
		methodCard:       {used: methodCard, want: methodCard},
		"bank":           {used: methodUSBankAccount, want: methodUSBankAccount},
		"missing":        {},
		"unknown":        {used: "link"},
		"stripe is down": {used: methodCard, err: errRetrieveFailed},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			_, invoiceID := e.seedStripeInvoice("pi_method", invoiceStatusOpen, 5000)
			srv := e.connectHook(newProcessingClient(payments.PaymentIntent{PaymentMethodType: tc.used}, tc.err))

			deliverConnect(t, srv, paymentSucceededPayload(t, "evt_method", e.AccountID, "pi_method"))

			if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != 1 || rows[0].amountCents != 5000 {
				t.Fatalf("payments = %+v, want the 5000 recorded once", rows)
			}
			got := testdb.Scalar[sql.NullString](t, e.DB.Admin, `SELECT stripe_method::text FROM payments WHERE invoice_id = $1`, invoiceID)
			if got.String != tc.want || got.Valid != (tc.want != "") {
				t.Fatalf("stripe_method = %+v, want %q", got, tc.want)
			}
		})
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededQueuesTheClientsReceipt holds
// #3427: a card Payment queues one "your payment was received" Notification
// naming the Payment, and nudges its worker. A replay of the event queues no
// second.
func TestPostConnectWebhookHandler_PaymentSucceededQueuesTheClientsReceipt(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	_, invoiceID := e.seedStripeInvoice("pi_receipt_test", invoiceStatusOpen, 5000)
	enq := &tasknudge.FakeEnqueuer{}
	srv := newConnectWebhookServerWithEnqueuer(e.DB, plainClient(), enq)
	t.Cleanup(srv.Close)

	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_receipt", e.AccountID, "pi_receipt_test"))
	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_receipt_again", e.AccountID, "pi_receipt_test"))

	paymentID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM payments WHERE invoice_id = $1`, invoiceID)
	got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM invoice_notice_outbox WHERE invoice_id = $1 AND payment_id = $2 AND kind = 'payment_received' AND status = 'pending'`, invoiceID, paymentID)
	if got != 1 {
		t.Fatalf("queued receipts = %d, want exactly 1", got)
	}
	if !slices.Contains(enq.Calls(), tasknudge.InvoiceNotice) {
		t.Fatalf("nudges = %v, want one for the Invoice notice", enq.Calls())
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededReplayIsNoOp proves the same
// event twice, and a distinct event for the same PaymentIntent, each leave one
// Payment and one Notification.
func TestPostConnectWebhookHandler_PaymentSucceededReplayIsNoOp(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	_, invoiceID := e.seedStripeInvoice("pi_paid_replay", invoiceStatusOpen, 5000)
	srv := e.connectHook(plainClient())
	payload := paymentSucceededPayload(t, "evt_pi_replay", e.AccountID, "pi_paid_replay")

	deliverConnect(t, srv, payload)
	deliverConnect(t, srv, payload)
	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_replay_other_id", e.AccountID, "pi_paid_replay"))

	if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != 1 {
		t.Fatalf("payments after replays = %d, want exactly 1", len(rows))
	}
	outbox := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM payment_received_outbox pro JOIN payments p ON p.id = pro.payment_id WHERE p.invoice_id = $1`, invoiceID)
	if outbox != 1 {
		t.Fatalf("payment_received_outbox rows after replays = %d, want exactly 1", outbox)
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededAgainstASettledInvoice proves
// the money is never refused: against an Invoice that is no longer open the
// Payment is recorded unless one already stands, the status is left alone,
// and the Activity entry flags a refund due.
func TestPostConnectWebhookHandler_PaymentSucceededAgainstASettledInvoice(t *testing.T) {
	cases := []struct {
		name         string
		status       string
		manualStands bool
		wantPayments int
	}{
		{"paid by hand while she was paying", invoiceStatusPaid, true, 1},
		{"voided while she was paying", invoiceStatusVoid, false, 1},
		{"written off while she was paying", invoiceStatusUncollectible, false, 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			engagementID, invoiceID := e.seedStripeInvoice("pi_settled", tc.status, 5000)
			if tc.manualStands {
				if _, err := e.DB.Admin.ExecContext(t.Context(),
					`INSERT INTO payments (invoice_id, stripe_payment_reference, amount_cents, paid_at, kind, method)
					 VALUES ($1, '', 5000, now(), 'manual', 'check')`, invoiceID,
				); err != nil {
					t.Fatalf("seed manual payment: %v", err)
				}
			}
			srv := e.connectHook(plainClient())

			deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_settled", e.AccountID, "pi_settled"))

			if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != tc.status {
				t.Fatalf("invoice status = %q, want %q left alone", status, tc.status)
			}
			if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != tc.wantPayments {
				t.Fatalf("payments = %d, want %d", len(rows), tc.wantPayments)
			}
			got := activityRows(t, e.DB, "invoice_paid", engagementID)
			if len(got) != 1 || got[0].diff["refundDue"] != true || got[0].diff["paymentIntentId"] != "pi_settled" || got[0].diff["amountCents"] != float64(paymentSucceededAmountCents) {
				t.Fatalf("invoice_paid rows = %+v, want one flagging refundDue for pi_settled with its amount", got)
			}
			wantRecorded := !tc.manualStands
			if got[0].diff["recordedAgainstThePayment"] != wantRecorded {
				t.Fatalf("diff = %v, want recordedAgainstThePayment %v", got[0].diff, wantRecorded)
			}
		})
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededSurvivesNudgeEnqueueFailure
// is ADR-0013's constraint at this write site: a Cloud Tasks failure after
// the commit must never turn the acknowledgment into anything but 200.
func TestPostConnectWebhookHandler_PaymentSucceededSurvivesNudgeEnqueueFailure(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	_, invoiceID := e.seedStripeInvoice("pi_paid_nudge_fail", invoiceStatusOpen, 5000)
	failingEnq := &tasknudge.FakeEnqueuer{Err: errors.New("cloud tasks unavailable")}
	srv := newConnectWebhookServerWithEnqueuer(e.DB, plainClient(), failingEnq)
	t.Cleanup(srv.Close)

	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_pi_nudge_fail", e.AccountID, "pi_paid_nudge_fail"))

	if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != 1 {
		t.Fatalf("payments for invoice = %d, want exactly 1 despite the enqueue failure", len(rows))
	}
}

// TestPostConnectWebhookHandler_PaymentSucceededUnrecognizedAccountDropped
// proves an event whose account matches no Practice is dropped, though the
// PaymentIntent id is known under a different account.
func TestPostConnectWebhookHandler_PaymentSucceededUnrecognizedAccountDropped(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	_, invoiceID := e.seedStripeInvoice("pi_wrong_account", invoiceStatusOpen, 5000)
	srv := e.connectHook(plainClient())

	deliverConnect(t, srv, paymentSucceededPayload(t, "evt_wrong_account", "acct_unrecognized_for_invoice", "pi_wrong_account"))

	if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != invoiceStatusOpen {
		t.Fatalf("invoice status = %q, want %q (untouched)", status, invoiceStatusOpen)
	}
	if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != 0 {
		t.Fatalf("payments = %d, want 0", len(rows))
	}
}

// TestPostConnectWebhookHandler_PaymentFailedLeavesInvoicePayable is #2224
// and #2225: a failed attempt, by whatever method, leaves the Invoice open,
// writes no Payment, and records the attempt as the Client's on the
// Engagement's ledger -- with no method when the event names none.
func TestPostConnectWebhookHandler_PaymentFailedLeavesInvoicePayable(t *testing.T) {
	cases := []struct{ name, method string }{
		{"a declined card", methodCard},
		{"a failed bank debit", methodUSBankAccount},
		{"no method named", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			engagementID, invoiceID := e.seedStripeInvoice("pi_failed_attempt", invoiceStatusOpen, 5000)
			srv := e.connectHook(plainClient())

			deliverConnect(t, srv, paymentFailedPayload(t, "evt_pi_failed", e.AccountID, "pi_failed_attempt", tc.method))

			if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != invoiceStatusOpen {
				t.Fatalf("invoice status = %q, want %q", status, invoiceStatusOpen)
			}
			if rows := paymentsForInvoice(t, e.DB, invoiceID); len(rows) != 0 {
				t.Fatalf("payments = %d, want 0", len(rows))
			}
			if got := storedPaymentIntentID(t, e.DB, invoiceID); got.String != "pi_failed_attempt" {
				t.Fatalf("stored PaymentIntent = %v, want kept for her next attempt", got)
			}
			got := activityRows(t, e.DB, "invoice_payment_failed", engagementID)
			if len(got) != 1 {
				t.Fatalf("invoice_payment_failed rows = %d, want 1", len(got))
			}
			if clientID := clientOfEngagement(t, e.DB, engagementID); got[0].actorKind != actorClient || got[0].clientID.String != clientID {
				t.Fatalf("actor = %s/%v, want the Client %s", got[0].actorKind, got[0].clientID, clientID)
			}
			method, has := got[0].diff["paymentMethodType"]
			if tc.method == "" && has {
				t.Fatalf("diff = %v, want no method", got[0].diff)
			}
			if tc.method != "" && method != tc.method {
				t.Fatalf("diff = %v, want paymentMethodType %q", got[0].diff, tc.method)
			}
		})
	}
}

func TestPostConnectWebhookHandler_PaymentFailedReplayIsNoOp(t *testing.T) {
	e := newEnv(t, connectAccountOnly())
	engagementID, _ := e.seedStripeInvoice("pi_failed_replay", invoiceStatusOpen, 5000)
	srv := e.connectHook(plainClient())
	payload := paymentFailedPayload(t, "evt_pi_failed_replay", e.AccountID, "pi_failed_replay", methodCard)

	deliverConnect(t, srv, payload)
	deliverConnect(t, srv, payload)

	if got := activityRows(t, e.DB, "invoice_payment_failed", engagementID); len(got) != 1 {
		t.Fatalf("invoice_payment_failed rows = %d, want 1 after a replay", len(got))
	}
}

// TestPostConnectWebhookHandler_PaymentCanceledForgetsThePaymentIntent proves
// a canceled PaymentIntent is cleared from an open Invoice, so the next visit
// to the pay screen makes a fresh one, and is left on an Invoice that is not
// open.
func TestPostConnectWebhookHandler_PaymentCanceledForgetsThePaymentIntent(t *testing.T) {
	cases := []struct {
		name       string
		status     string
		wantStored bool
	}{
		{"an open Invoice", invoiceStatusOpen, false},
		{"a paid Invoice", invoiceStatusPaid, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			_, invoiceID := e.seedStripeInvoice("pi_canceled", tc.status, 5000)
			srv := e.connectHook(plainClient())

			deliverConnect(t, srv, paymentCanceledPayload(t, "evt_pi_canceled", e.AccountID, "pi_canceled"))

			if got := storedPaymentIntentID(t, e.DB, invoiceID); got.Valid != tc.wantStored {
				t.Fatalf("stored PaymentIntent = %v, want stored=%v", got, tc.wantStored)
			}
			if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != tc.status {
				t.Fatalf("invoice status = %q, want %q", status, tc.status)
			}
		})
	}
}
