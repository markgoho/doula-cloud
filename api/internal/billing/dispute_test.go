package billing_test

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/testdb"
)

const (
	disputeCreated   = "charge.dispute.created"
	disputeClosed    = "charge.dispute.closed"
	disputeWithdrawn = "charge.dispute.funds_withdrawn"
)

type disputeEnv struct {
	*webhookEnv
	events int
}

func newDisputeEnv(t *testing.T) *disputeEnv {
	t.Helper()
	return &disputeEnv{webhookEnv: newWebhookEnv(t)}
}

func (e *disputeEnv) nextEventID() string {
	e.events++
	return "evt_dispute_" + time.Now().Format("150405.000000000") + "_" + strings.Repeat("x", e.events)
}

// buy records a purchase of quantity Credits through the webhook and returns
// the lot.
func (e *disputeEnv) buy(paymentIntentID string, quantity int) string {
	e.T.Helper()
	e.deliver(pricedCheckoutPayload(e.T, e.nextEventID(), e.Practice, quantity, int64(quantity)*seedUnitPriceCents, 0, paymentIntentID), webhookTestSecret, http.StatusOK)
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT id FROM credit_ledger WHERE stripe_payment_intent_id = $1 AND origin = 'purchase'`, paymentIntentID)
}

func (e *disputeEnv) event(eventType, disputeID, paymentIntentID, status string) []byte {
	e.T.Helper()
	object := map[string]any{
		"id":      disputeID,
		objectKey: "dispute",
		"amount":  10000,
		"created": time.Date(2026, 3, 4, 15, 0, 0, 0, time.UTC).Unix(),
		"status":  status,
	}
	if paymentIntentID != "" {
		object["payment_intent"] = paymentIntentID
	}
	return buildEventPayload(e.T, e.nextEventID(), eventType, object)
}

func (e *disputeEnv) send(eventType, disputeID, paymentIntentID, status string) {
	e.T.Helper()
	e.deliver(e.event(eventType, disputeID, paymentIntentID, status), webhookTestSecret, http.StatusOK)
}

func (e *disputeEnv) remaining(lotID string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT remaining FROM credit_lots($1, now()) WHERE id = $2`, e.Practice, lotID)
}

func (e *disputeEnv) refundableLot(lotID string) bool {
	e.T.Helper()
	return testdb.Scalar[bool](e.T, e.DB.Admin, `SELECT refundable FROM credit_lots($1, now()) WHERE id = $2`, e.Practice, lotID)
}

func (e *disputeEnv) paused() bool {
	e.T.Helper()
	tx := practiceTx(e.T, e.DB, e.Practice)
	defer func() { _ = tx.Rollback() }()
	err := billing.RequireNoOpenDispute(e.T.Context(), tx, e.Practice)
	if err != nil && !errors.Is(err, billing.ErrDisputeOpen) {
		e.T.Fatalf("RequireNoOpenDispute: %v", err)
	}
	return err != nil
}

func (e *disputeEnv) acts(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM activity WHERE practice_id = $1 AND action = $2`, e.Practice, action)
}

func (e *disputeEnv) disputeRows() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM credit_ledger WHERE practice_id = $1 AND origin IN ('dispute', 'dispute_return')`, e.Practice)
}

func (e *disputeEnv) want(step string, balance, rows int, paused bool) {
	e.T.Helper()
	if got := e.credited(); got != balance {
		e.T.Fatalf("%s: balance = %d, want %d", step, got, balance)
	}
	if got := e.disputeRows(); got != rows {
		e.T.Fatalf("%s: dispute ledger rows = %d, want %d", step, got, rows)
	}
	if got := e.paused(); got != paused {
		e.T.Fatalf("%s: paused = %t, want %t", step, got, paused)
	}
	requireLotsSumToBalance(e.T, e.DB, e.Practice, step, balance)
}

// The draw takes what is unspent of the disputed lot and nothing else, and a
// win puts it back on that lot, at its price and with its refund deadline.
func TestDispute_DrawsTheUnspentLotAndAWinReturnsIt(t *testing.T) {
	e := newDisputeEnv(t)
	testdb.SeedOperatorAct(t, e.DB, "Operator")
	// The bonus is the oldest lot, so it is spent before the purchases.
	seedSignupBonus(t, e.DB, e.Practice)
	lot2 := e.buy("pi_two", 5)
	other := e.buy("pi_other", 2)
	consume(t, e.DB, e.Practice, seedEngagements(t, e.DB, e.Practice, 5))
	before := e.credited()
	held, otherHeld := e.remaining(lot2), e.remaining(other)
	if held == 0 {
		t.Fatal("setup: nothing left to dispute")
	}

	e.send(disputeCreated, "dp_one", "pi_two", "needs_response")
	e.want("opened", before-held, 1, true)
	if e.remaining(lot2) != 0 || e.remaining(other) != otherHeld {
		t.Fatalf("lots after the draw: disputed %d, other %d want %d", e.remaining(lot2), e.remaining(other), otherHeld)
	}
	if e.acts("credit_dispute_opened") != 1 {
		t.Fatal("no opening in Activity")
	}

	e.send(disputeCreated, "dp_one", "pi_two", "needs_response")
	e.send(disputeWithdrawn, "dp_one", "pi_two", "under_review")
	e.want("repeated", before-held, 1, true)

	e.send(disputeClosed, "dp_one", "pi_two", "won")
	e.want("won", before, 2, false)
	if e.remaining(lot2) != held || !e.refundableLot(lot2) {
		t.Fatalf("returned lot: remaining %d refundable %t, want %d true", e.remaining(lot2), e.refundableLot(lot2), held)
	}
	if e.acts("credit_dispute_won") != 1 {
		t.Fatal("no win in Activity")
	}

	e.send(disputeClosed, "dp_one", "pi_two", "won")
	e.send(disputeClosed, "dp_one", "pi_two", "lost")
	e.send(disputeCreated, "dp_one", "pi_two", "needs_response")
	e.want("late events", before, 2, false)
	if e.acts("credit_dispute_opened") != 1 || e.acts("credit_dispute_won") != 1 {
		t.Fatal("Activity repeated")
	}
}

// The same event delivered twice is dropped on its id.
func TestDispute_ReplayedEventIsDropped(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 2)
	payload := e.event(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.deliver(payload, webhookTestSecret, http.StatusOK)
	e.deliver(payload, webhookTestSecret, http.StatusOK)
	e.want("replayed", 0, 1, true)
}

func TestDispute_LostKeepsTheCreditsUntilAnAppealWins(t *testing.T) {
	e := newDisputeEnv(t)
	lot := e.buy("pi_one", 4)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.send(disputeClosed, "dp_one", "pi_one", "lost")
	e.want("lost", 0, 1, false)
	if e.refundableLot(lot) {
		t.Fatal("a lost purchase is refundable")
	}
	if e.acts("credit_dispute_lost") != 1 {
		t.Fatal("no loss in Activity")
	}
	e.send(disputeClosed, "dp_one", "pi_one", "won")
	e.want("appeal won", 4, 2, false)
}

// A closed event ahead of the created one ends in the same rows.
func TestDispute_ClosedBeforeCreatedConverges(t *testing.T) {
	cases := []struct {
		status        string
		balance, rows int
	}{{"won", 3, 2}, {"lost", 0, 1}}
	for _, c := range cases {
		t.Run(c.status, func(t *testing.T) {
			e := newDisputeEnv(t)
			e.buy("pi_one", 3)
			e.send(disputeClosed, "dp_one", "pi_one", c.status)
			e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
			e.want(c.status, c.balance, c.rows, false)
			if e.acts("credit_dispute_opened") != 1 || e.acts("credit_dispute_"+c.status) != 1 {
				t.Fatal("Activity should hold the opening and the closing")
			}
		})
	}
}

func TestDispute_AnInquiryRemovesAndBlocksNothing(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 3)
	e.send(disputeCreated, "dp_one", "pi_one", "warning_needs_response")
	e.send(disputeCreated, "dp_one", "pi_one", "warning_under_review")
	e.send(disputeClosed, "dp_one", "pi_one", "warning_closed")
	e.want("inquiry closed", 3, 0, false)
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM credit_disputes`); n != 0 {
		t.Fatalf("disputes on file = %d, want none", n)
	}

	// An inquiry that the bank then turns into a dispute.
	e.send(disputeCreated, "dp_two", "pi_one", "warning_needs_response")
	e.send(disputeWithdrawn, "dp_two", "pi_one", "needs_response")
	e.want("escalated", 0, 1, true)
	e.send(disputeClosed, "dp_two", "pi_one", "prevented")
	e.want("prevented", 3, 2, false)
}

func TestDispute_OnAnotherPaymentTouchesNothing(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 3)
	e.send(disputeCreated, "dp_none", "pi_elsewhere", "needs_response")
	e.send(disputeClosed, "dp_none", "pi_elsewhere", "lost")
	e.send(disputeCreated, "dp_no_payment", "", "needs_response")
	e.send(disputeCreated, "dp_new_status", "pi_one", "a_status_stripe_adds")
	e.want("unrelated", 3, 0, false)
	e.deliver(buildEventPayload(t, "evt_bad_dispute", disputeCreated, map[string]any{"amount": "much"}), webhookTestSecret, http.StatusBadRequest)
}

func TestDispute_AFullySpentLotStillPausesNewWork(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 2)
	consume(t, e.DB, e.Practice, seedEngagements(t, e.DB, e.Practice, 2))
	seedSignupBonus(t, e.DB, e.Practice)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.want("spent", 3, 0, true)
	e.send(disputeClosed, "dp_one", "pi_one", "won")
	e.want("spent, won", 3, 0, false)
}

func TestDispute_ThePauseLastsUntilTheLastCloses(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 2)
	e.buy("pi_two", 3)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.send(disputeCreated, "dp_two", "pi_two", "needs_response")
	e.want("both open", 0, 2, true)
	e.send(disputeClosed, "dp_one", "pi_one", "won")
	e.want("one closed", 2, 3, true)
	e.send(disputeClosed, "dp_two", "pi_two", "lost")
	e.want("both closed", 2, 3, false)
}

// Two disputes of one payment: nothing comes back until neither holds it.
func TestDispute_OfOnePaymentTwiceReturnsOnceNeitherHoldsIt(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 2)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.send(disputeCreated, "dp_two", "pi_one", "needs_response")
	e.send(disputeClosed, "dp_one", "pi_one", "won")
	e.want("first won", 0, 1, true)
	e.send(disputeClosed, "dp_two", "pi_one", "won")
	e.want("second won", 2, 2, false)
}

func TestDispute_AheadOfItsPurchaseIsAppliedWhenThePurchaseArrives(t *testing.T) {
	cases := []struct {
		name, status  string
		balance, rows int
		paused        bool
	}{
		{name: "open", status: "needs_response", balance: 0, rows: 1, paused: true},
		{name: "already won", status: "won", balance: 2, rows: 2},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newDisputeEnv(t)
			e.send(disputeCreated, "dp_one", "pi_one", c.status)
			e.send(disputeCreated, "dp_one", "pi_one", c.status)
			e.buy("pi_one", 2)
			e.want(c.name, c.balance, c.rows, c.paused)
		})
	}
}

// A deleted Practice's balance is forfeited, and Stripe still gets its 200.
func TestDispute_AtADeletedPracticeIsAcknowledged(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 2)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.buy("pi_two", 1)
	requested := time.Now().Add(-40 * 24 * time.Hour)
	deleted := requested.Add(30 * 24 * time.Hour)
	forfeit(t, e.DB, e.Practice, deleted)
	testdb.SeedPracticeDeletion(t, e.DB, e.Practice, requested, deleted, &deleted)

	e.send(disputeClosed, "dp_one", "pi_one", "won")
	e.send(disputeCreated, "dp_two", "pi_two", "needs_response")
	if got := e.credited(); got != 0 {
		t.Fatalf("balance = %d, want 0", got)
	}
}

// An approval that holds the Practice's lock finishes before a dispute draws,
// so the two never take the same Credit.
func TestDispute_WaitsForARunningApproval(t *testing.T) {
	e := newDisputeEnv(t)
	e.DB.OptOutOfOneConnectionPool("an approval holds one connection while the webhook takes another")
	lot := e.buy("pi_one", 2)
	engagements := seedEngagements(t, e.DB, e.Practice, 1)
	tx := practiceTx(t, e.DB, e.Practice)
	if err := billing.RequireNoOpenDispute(t.Context(), tx, e.Practice); err != nil {
		t.Fatalf("RequireNoOpenDispute: %v", err)
	}
	payload := e.event(disputeCreated, "dp_one", "pi_one", "needs_response")
	done := make(chan struct{})
	go func() {
		defer close(done)
		e.deliver(payload, webhookTestSecret, http.StatusOK)
	}()
	awaitLockWaiter(t, e.DB, done)
	if err := billing.ConsumeCredit(t.Context(), tx, e.Practice, engagements[0]); err != nil {
		t.Fatalf("ConsumeCredit: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	<-done
	e.want("after both", 0, 1, true)
	if got := e.remaining(lot); got != 0 {
		t.Fatalf("remaining = %d", got)
	}
}

// An approval arriving while a dispute is being recorded reads it.
func TestDispute_IsReadByAnApprovalThatWaitedForIt(t *testing.T) {
	e := newDisputeEnv(t)
	lot := e.buy("pi_one", 2)
	dispute := e.DB.BeginAdmin(t)
	for _, q := range []string{
		`SELECT id FROM practices WHERE id = $1 FOR NO KEY UPDATE`,
		`INSERT INTO credit_disputes (stripe_dispute_id, stripe_payment_intent_id, practice_id, lot_id, amount_cents, state, opened_at)
		 SELECT 'dp_one', 'pi_one', $1, id, 4000, 'open', now() FROM credit_ledger WHERE practice_id = $1`,
	} {
		if _, err := dispute.ExecContext(t.Context(), q, e.Practice); err != nil {
			t.Fatalf("record dispute: %v", err)
		}
	}
	approval := practiceTx(t, e.DB, e.Practice)
	result := make(chan error, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		result <- billing.RequireNoOpenDispute(context.Background(), approval, e.Practice)
	}()
	awaitLockWaiter(t, e.DB, done)
	if err := dispute.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	if err := <-result; !errors.Is(err, billing.ErrDisputeOpen) {
		t.Fatalf("approval of lot %s = %v, want ErrDisputeOpen", lot, err)
	}
}

// awaitLockWaiter blocks until another backend is waiting on a lock, and
// fails where the other side finishes without ever waiting.
func awaitLockWaiter(t *testing.T, db *testdb.DB, done <-chan struct{}) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		select {
		case <-done:
			t.Fatal("finished without waiting for the Practice's lock")
		default:
		}
		if testdb.Scalar[bool](t, db.Admin,
			`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock')`) {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("nothing waited on a lock")
}

func TestDispute_EmailsEachOperatorOnce(t *testing.T) {
	e := newDisputeEnv(t)
	testdb.SeedOperatorAct(t, e.DB, "Operator")
	e.buy("pi_one", 5)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	e.send(disputeWithdrawn, "dp_one", "pi_one", "needs_response")

	sender := &mail.FakeSender{}
	runDisputeAlerts(t, e.DB, sender)
	runDisputeAlerts(t, e.DB, sender)

	sent := sender.Sent()
	if len(sent) != 1 || sent[0].To != "operator@example.com" {
		t.Fatalf("sent = %+v, want one email to the operator", sent)
	}
	for _, want := range []string{"Practice: Webhook Practice", "Amount: $100.00", "Opened: March 4, 2026", "https://ops.example.test/disputes"} {
		if !strings.Contains(sent[0].Text, want) {
			t.Errorf("email lacks %q:\n%s", want, sent[0].Text)
		}
	}
}

func TestDispute_AlertWithNoOperatorIsSkipped(t *testing.T) {
	e := newDisputeEnv(t)
	e.buy("pi_one", 1)
	e.send(disputeCreated, "dp_one", "pi_one", "needs_response")
	sender := &mail.FakeSender{}
	runDisputeAlerts(t, e.DB, sender)
	if len(sender.Sent()) != 0 {
		t.Fatalf("sent %d", len(sender.Sent()))
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM dispute_alert_outbox`); got != "skipped" {
		t.Fatalf("status = %s, want skipped", got)
	}
}

func runDisputeAlerts(t *testing.T, db *testdb.DB, sender mail.Sender) {
	t.Helper()
	w := billing.NewDisputeAlertWorker(outbox.Mailer{Sender: sender, Now: time.Now, From: testLowCreditSenderAddr, ReplyTo: "support@b.test"}, "https://ops.example.test")
	db.RunAsRosterWorker(t, w.ProcessPending)
}

func TestGetBalanceHandler_ListsDisputes(t *testing.T) {
	e := newEnv(t)
	if got := e.balance().Disputes; got == nil || len(got) != 0 {
		t.Fatalf("disputes = %+v, want an empty list", got)
	}
	e.seedLedger(originPurchase, 2)
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO credit_disputes (stripe_dispute_id, stripe_payment_intent_id, practice_id, lot_id, amount_cents, state, opened_at)
		 SELECT 'dp_one', 'pi_seed', practice_id, id, 4000, 'open', now() FROM credit_ledger WHERE practice_id = $1`, e.Practice.ID,
	); err != nil {
		t.Fatalf("seed dispute: %v", err)
	}
	got := e.balance().Disputes
	if len(got) != 1 || got[0].State != billing.DisputeOpen || got[0].AmountCents != 4000 || got[0].ClosedAt != nil {
		t.Fatalf("disputes = %+v", got)
	}
}
