package outbox_test

import (
	"context"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/welcomecredits"
)

// rosterKind is one of the outboxes whose mail goes to several Staff members:
// the worker that sends it, and the due row its write site leaves.
type rosterKind struct {
	table  string
	worker func(outbox.Mailer) outbox.Processor
	queue  func(e *rosterEnv)
}

var rosterKinds = []rosterKind{
	{"low_credit_outbox", func(m outbox.Mailer) outbox.Processor { return billing.Worker{Mailer: m} }, func(e *rosterEnv) {
		e.exec(`INSERT INTO low_credit_outbox (practice_id) VALUES ($1)`, e.practiceID)
	}},
	{"payout_outbox", func(m outbox.Mailer) outbox.Processor { return payments.Worker{Mailer: m} }, func(e *rosterEnv) {
		e.exec(`UPDATE practices SET stripe_connect_requirements_due = '{individual.dob}' WHERE id = $1`, e.practiceID)
		e.exec(`INSERT INTO payout_outbox (practice_id, next_attempt_at) VALUES ($1, now())`, e.practiceID)
	}},
	{"payment_received_outbox", func(m outbox.Mailer) outbox.Processor { return payments.PaymentReceivedWorker{Mailer: m} }, func(e *rosterEnv) {
		testdb.SeedUnsettledInvoice(e.T, e.DB, e.practiceID)
		e.exec(`INSERT INTO payments (invoice_id, stripe_payment_reference, amount_cents, paid_at, kind)
		        SELECT id, 'pi_roster', 5000, now(), 'stripe' FROM invoices WHERE practice_id = $1`, e.practiceID)
		e.exec(`INSERT INTO payment_received_outbox (payment_id, practice_id) SELECT id, $1 FROM payments`, e.practiceID)
	}},
	{"connect_nudge_outbox", func(m outbox.Mailer) outbox.Processor { return payments.ConnectNudgeWorker{Mailer: m} }, func(e *rosterEnv) {
		e.exec(`INSERT INTO connect_nudge_outbox (practice_id, requested_by_staff_id) VALUES ($1, $2)`, e.practiceID, e.owners[0])
	}},
	{"practice_deletion_outbox", func(m outbox.Mailer) outbox.Processor { return practicedeletion.Worker{Mailer: m} }, func(e *rosterEnv) {
		testdb.SeedPracticeDeletion(e.T, e.DB, e.practiceID, time.Now(), time.Now().AddDate(0, 0, 7), nil)
		e.exec(`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at) VALUES ($1, 'reminder', now())`, e.practiceID)
	}},
	{"welcome_credits_outbox", func(m outbox.Mailer) outbox.Processor { return welcomecredits.Worker{Mailer: m} }, func(e *rosterEnv) {
		e.exec(`INSERT INTO welcome_credits_outbox (practice_id, next_attempt_at, created_at) VALUES ($1, now(), now())`, e.practiceID)
	}},
	{"coverage_gap_outbox", func(m outbox.Mailer) outbox.Processor { return oncall.GapNoticeWorker{Mailer: m} }, func(e *rosterEnv) {
		_, engagementID := testdb.SeedEngagement(e.T, e.DB, e.practiceID)
		gapID := testdb.Scalar[string](e.T, e.DB.Admin,
			`INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, created_by, starts_at, ends_at)
			 VALUES ($1, $2, $2, now(), now() + interval '2 days') RETURNING id`, engagementID, e.owners[0])
		e.exec(`INSERT INTO coverage_gap_outbox (practice_id, gap_id, requested_by_staff_id) VALUES ($1, $2, $3)`, e.practiceID, gapID, e.owners[0])
	}},
}

// flakySender delivers a message unless its address is down.
type flakySender struct {
	mu   sync.Mutex
	to   []string
	down map[string]error
}

func (s *flakySender) Send(_ context.Context, msg mail.Message) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.down[msg.To]; err != nil {
		return err
	}
	s.to = append(s.to, msg.To)
	return nil
}

// rosterEnv is a Practice with three Owners and one due row of kind.
type rosterEnv struct {
	T          *testing.T
	DB         *testdb.DB
	kind       rosterKind
	practiceID string
	owners     []string
	sender     *flakySender
}

func newRosterEnv(t *testing.T, kind rosterKind) *rosterEnv {
	t.Helper()
	e := &rosterEnv{T: t, DB: testdb.New(t), kind: kind, sender: &flakySender{}}
	e.practiceID = testdb.SeedPractice(t, e.DB, "Roster Practice")
	for _, uid := range []string{"first", "second", "third"} {
		e.join(uid)
	}
	slices.Sort(e.owners)
	kind.queue(e)
	return e
}

func (e *rosterEnv) exec(query string, args ...any) {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(), query, args...); err != nil {
		e.T.Fatalf("%s: %v", query, err)
	}
}

func (e *rosterEnv) join(uid string) {
	e.T.Helper()
	e.owners = append(e.owners, testdb.SeedStaffAtPractice(e.T, e.DB, e.practiceID, uid, []string{roleOwner}, "employee"))
}

// addresses are the Owners' in the order the roster names them.
func (e *rosterEnv) addresses() []string {
	e.T.Helper()
	return testdb.Column[string](e.T, e.DB.Admin,
		`SELECT s.email FROM staff s JOIN practice_memberships pm ON pm.staff_id = s.id WHERE pm.practice_id = $1 ORDER BY s.id`, e.practiceID)
}

// drain makes every pending row due and runs one tick.
func (e *rosterEnv) drain() {
	e.T.Helper()
	e.exec(`UPDATE ` + e.kind.table + ` SET next_attempt_at = now() - interval '1 minute' WHERE status = 'pending'`)
	srv := newDrainServer(e.DB, secretKey, []outbox.Registration{{Path: onlyPath, Door: outbox.NotificationDoor, Worker: e.kind.worker(outbox.Mailer{
		Sender: e.sender, Now: time.Now, AppBaseURL: "https://app.example.test", From: testFrom, ReplyTo: testReplyTo,
	})}})
	defer srv.Close()
	resp := postTo(e.T, srv, outbox.DrainPath, secretKey)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		e.T.Fatalf("drain = %d, want 200", resp.StatusCode)
	}
}

func (e *rosterEnv) wantMailed(want ...string) {
	e.T.Helper()
	got := slices.Clone(e.sender.to)
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		e.T.Fatalf("mailed %v, want %v", got, want)
	}
}

func forEachRosterKind(t *testing.T, test func(e *rosterEnv)) {
	t.Helper()
	for _, kind := range rosterKinds {
		t.Run(kind.table, func(t *testing.T) { test(newRosterEnv(t, kind)) })
	}
}

func TestRoster_WhenTheSecondOwnersMailFailsOnceEachGetsExactlyOne(t *testing.T) {
	forEachRosterKind(t, func(e *rosterEnv) {
		to := e.addresses()
		e.sender.down = map[string]error{to[1]: errTransient}
		e.drain()

		e.sender.down = nil
		e.drain()
		e.drain()

		e.wantMailed(to...)
	})
}

func TestRoster_AnAddressThatKeepsFailingIsGivenUpOnByItself(t *testing.T) {
	forEachRosterKind(t, func(e *rosterEnv) {
		to := e.addresses()
		e.sender.down = map[string]error{to[1]: errTransient}
		for attempt := range outbox.MaxAttempts {
			e.drain()
			if attempt == outbox.MaxAttempts-2 {
				e.wantRow(1, "pending 4 transient send failure")
			}
		}

		e.wantMailed(to[0], to[2])
		e.wantRow(1, "dead_lettered 5 retries_exhausted transient send failure")
	})
}

func TestRoster_ASuppressedOwnerCostsTheOthersNothing(t *testing.T) {
	forEachRosterKind(t, func(e *rosterEnv) {
		to := e.addresses()
		e.sender.down = map[string]error{to[0]: mail.ErrSuppressed}
		e.drain()

		e.wantMailed(to[1], to[2])
		e.wantRow(0, "dead_lettered 0 own_data "+mail.ErrSuppressed.Error())
	})
}

// Between the first attempt and the retry the second Owner leaves and a
// fourth joins: the one who left is not mailed, and neither is the one who
// joined after the event.
func TestRoster_WhoJoinsOrLeavesBeforeTheRetry(t *testing.T) {
	forEachRosterKind(t, func(e *rosterEnv) {
		to := e.addresses()
		e.sender.down = map[string]error{to[1]: errTransient, to[2]: errTransient}
		e.drain()
		testdb.RemoveMembership(e.T, e.DB, e.owners[1])
		e.join("fourth")

		e.sender.down = nil
		e.drain()

		e.wantMailed(to[0], to[2])
		e.wantRow(1, "skipped 1 no_recipients")
	})
}

// wantRow checks the state, the attempts, the reason and the last error of
// the row of the Owner at position i of addresses.
func (e *rosterEnv) wantRow(i int, want string) {
	e.T.Helper()
	got := testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT concat_ws(' ', status, attempt_count, dead_letter_reason, skip_reason, last_error) FROM `+e.kind.table+` WHERE recipient_staff_id = $1`, e.owners[i])
	if got != want {
		e.T.Fatalf("the row is %q, want %q", got, want)
	}
}
