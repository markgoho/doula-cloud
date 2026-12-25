package practicedeletion_test

import (
	"encoding/json/v2"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/testdb"
)

const testAppBaseURL = "https://app.example.test" //nolint:gosec // test fixture URL, not a credential
const statusSent = "sent"

func newTestWorker(sender mail.Sender) practicedeletion.Worker {
	return practicedeletion.Worker{
		Sender: sender, Now: time.Now, AppBaseURL: testAppBaseURL, From: "a@b.test", ReplyTo: "support@b.test"}
}

// seedOutboxRow inserts a practice_deletion_outbox row directly, the
// same shape billing's own seedLowCreditOutboxRow uses for that table.
//
// runWorker's claim query reads next_attempt_at against Postgres's own
// now(), so a caller that means "due" must pass a margin far larger than
// any plausible host-vs-container clock skew -- time.Now().Add(-time.Minute)
// throughout this file -- rather than a bare time.Now(), which a VM-backed
// container engine (Podman/Docker Desktop on macOS) can read as not yet
// due. See "A due-time fixture must not compare two clocks" in
// docs/testing/api.md.
func seedOutboxRow(t *testing.T, db *testdb.DB, practiceID, act string, nextAttemptAt time.Time) string {
	t.Helper()
	var id string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at) VALUES ($1, $2, $3) RETURNING id`,
		practiceID, act, nextAttemptAt,
	).Scan(&id); err != nil {
		t.Fatalf("seed practice_deletion_outbox row: %v", err)
	}
	return id
}

// markPendingDeletion seeds the practices columns InitiateHandler would
// have set, without going through the handler -- these tests exercise
// the worker in isolation from the request that enqueues its rows.
func markPendingDeletion(t *testing.T, db *testdb.DB, practiceID string, finalizeAt time.Time) {
	t.Helper()
	testdb.SeedPracticeDeletion(t, db, practiceID, finalizeAt.Add(-practicedeletion.RestoreWindow), finalizeAt, nil)
}

func runWorker(t *testing.T, db *testdb.DB, w practicedeletion.Worker) {
	t.Helper()
	db.RunAsRosterWorker(t, w.ProcessPending)
}

func seedOwnerEmail(t *testing.T, db *testdb.DB, staffID, email string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE staff SET email = $2 WHERE id = $1`, staffID, email); err != nil {
		t.Fatalf("seed owner email: %v", err)
	}
}

// runAct seeds a due act row for practiceID, runs the worker once and
// requires the row to be settled as sent, whether or not it acted.
func runAct(t *testing.T, db *testdb.DB, practiceID, act string, sender mail.Sender) {
	t.Helper()
	runActTo(t, db, practiceID, act, sender, statusSent)
}

// runActTo is runAct for an act that must leave its row in want: sent,
// or for a Practice restored before the act came due, "skipped:<reason>".
func runActTo(t *testing.T, db *testdb.DB, practiceID, act string, sender mail.Sender, want string) {
	t.Helper()
	rowID := seedOutboxRow(t, db, practiceID, act, time.Now().Add(-time.Minute))
	runWorker(t, db, newTestWorker(sender))
	got := testdb.Scalar[string](t, db.Admin,
		`SELECT status::text || COALESCE(':' || skip_reason::text, '') FROM practice_deletion_outbox WHERE id = $1`, rowID)
	if got != want {
		t.Fatalf("status = %s, want %s", got, want)
	}
}

// newOwnedPractice is a Practice with one Owner at the given identity.
func newOwnedPractice(t *testing.T, db *testdb.DB, uid string) (practiceID, staffID string) {
	t.Helper()
	return testdb.SeedStaffAtNewPractice(t, db, uid, []string{ownerRole}, "employee")
}

func seedClient(t *testing.T, db *testdb.DB, practiceID string) string {
	t.Helper()
	return testdb.Scalar[string](t, db.Admin,
		`INSERT INTO clients (practice_id, given_name, email) VALUES ($1, 'Ada', 'ada@example.test') RETURNING id`, practiceID)
}

func practiceDeletedAt(t *testing.T, db *testdb.DB, practiceID string) *time.Time {
	t.Helper()
	return testdb.Scalar[*time.Time](t, db.Admin, `SELECT deleted_at FROM practices WHERE id = $1`, practiceID)
}

func finalizedActivity(t *testing.T, db *testdb.DB, column, practiceID string) string {
	t.Helper()
	return testdb.Scalar[string](t, db.Admin,
		`SELECT `+column+` FROM activity WHERE subject_kind = 'practice' AND subject_id = $1 AND action = 'practice_deletion_finalized'`,
		practiceID)
}

func TestWorker_ReminderMailsCurrentOwners(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-mails")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	markPendingDeletion(t, db, practiceID, time.Now().Add(7*24*time.Hour))

	sender := &mail.FakeSender{}
	runAct(t, db, practiceID, "reminder", sender)

	sent := sender.Sent()
	if len(sent) != 1 {
		t.Fatalf("mails sent = %d, want 1", len(sent))
	}
	if sent[0].To != "owner@example.test" {
		t.Fatalf("To = %s, want owner@example.test", sent[0].To)
	}
}

func TestWorker_ReminderSkipsWhenNoLongerPending(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-restored")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	// No markPendingDeletion call: the Practice was restored (or never
	// pending), so deletion_requested_at is null -- the skip-at-send
	// recheck's own condition.
	sender := &mail.FakeSender{}
	runActTo(t, db, practiceID, "reminder", sender, restoredSkip)

	if len(sender.Sent()) != 0 {
		t.Fatalf("mails sent = %d, want 0", len(sender.Sent()))
	}
}

// A test Practice's Owners can carry made-up addresses, so its reminder is
// skipped, and the row says why (#3434).
func TestWorker_ReminderSkipsATestPractice(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-for-testing")
	seedOwnerEmail(t, db, staffID, "made-up@example.com")
	markPendingDeletion(t, db, practiceID, time.Now().Add(7*24*time.Hour))
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET for_testing = true WHERE id = $1`, practiceID); err != nil {
		t.Fatalf("mark for testing: %v", err)
	}
	sender := &mail.FakeSender{}
	runActTo(t, db, practiceID, "reminder", sender, "skipped:practice_for_testing")

	if len(sender.Sent()) != 0 {
		t.Fatalf("mails sent = %d, want 0", len(sender.Sent()))
	}
}

// The finalize on day 30 still runs for a test Practice.
func TestWorker_FinalizeStillRunsForATestPractice(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-for-testing")
	markPendingDeletion(t, db, practiceID, time.Now())
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET for_testing = true WHERE id = $1`, practiceID); err != nil {
		t.Fatalf("mark for testing: %v", err)
	}
	runActTo(t, db, practiceID, "finalize", &mail.FakeSender{}, "sent")

	if practiceDeletedAt(t, db, practiceID) == nil {
		t.Fatal("deleted_at is null, want the test Practice finalized")
	}
}

// restoredSkip is the row an act for a restored Practice leaves: skipped,
// and saying why.
const restoredSkip = "skipped:practice_restored"

// A reminder claimed after the Practice was already finalized has nothing
// left to remind anyone of, and says so rather than reading as restored.
func TestWorker_ReminderSkipsAnAlreadyFinalizedPractice(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-finalized")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	markPendingDeletion(t, db, practiceID, time.Now())
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET deleted_at = now() WHERE id = $1`, practiceID); err != nil {
		t.Fatalf("finalize: %v", err)
	}
	sender := &mail.FakeSender{}
	runActTo(t, db, practiceID, "reminder", sender, "skipped:already_resolved")

	if len(sender.Sent()) != 0 {
		t.Fatalf("mails sent = %d, want 0", len(sender.Sent()))
	}
}

func TestWorker_FinalizeErasesClientsForfeitsCreditsAndStampsDeletedAt(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-happy")
	markPendingDeletion(t, db, practiceID, time.Now())
	clientID := seedClient(t, db, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO credit_ledger (practice_id, origin, quantity) VALUES ($1, 'signup_bonus', 3)`, practiceID,
	); err != nil {
		t.Fatalf("seed ledger: %v", err)
	}

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	if erasedAt := testdb.Scalar[*time.Time](t, db.Admin, `SELECT erased_at FROM clients WHERE id = $1`, clientID); erasedAt == nil {
		t.Fatal("client not erased by finalization")
	}
	if practiceDeletedAt(t, db, practiceID) == nil {
		t.Fatal("practice not stamped deleted_at")
	}
	if balance := testdb.Scalar[int](t, db.Admin, `SELECT COALESCE(SUM(quantity), 0) FROM credit_ledger WHERE practice_id = $1`, practiceID); balance != 0 {
		t.Fatalf("balance after forfeiture = %d, want 0", balance)
	}
	// One forfeit row per lot, naming it, stamped at the instant the
	// Practice was deleted (billing.Forfeit, 00176).
	if n := testdb.Scalar[int](t, db.Admin,
		`SELECT count(*) FROM credit_ledger f JOIN practices p ON p.id = f.practice_id
		  WHERE f.practice_id = $1 AND f.origin = 'forfeit' AND f.drawn_lot_id IS NOT NULL AND f.created_at = p.deleted_at`,
		practiceID); n != 1 {
		t.Fatalf("forfeit rows naming their lot at the deletion's instant = %d, want 1", n)
	}
	if actorKind := finalizedActivity(t, db, "actor_kind::text", practiceID); actorKind != "system" {
		t.Fatalf("actor_kind = %s, want system", actorKind)
	}
	if actorStaffID := testdb.Scalar[*string](t, db.Admin,
		`SELECT actor_staff_id FROM activity WHERE subject_kind = 'practice' AND subject_id = $1 AND action = 'practice_deletion_finalized'`,
		practiceID); actorStaffID != nil {
		t.Fatalf("actor_staff_id = %v, want null for a system actor", *actorStaffID)
	}
}

// TestWorker_FinalizeDestroysClientFeedbackAndLeavesStaffFeedback is
// #1525's Practice Deletion AC, both halves in one finalization: a
// Client's Feedback is reached through the same client.Erase cascade
// that erases her, with a "close as erased" job for its issue, and a
// Staff member's Feedback from under the deleted Practice stays exactly
// as it was (#1501 Q3: "Staff items survive it"), with no close queued.
func TestWorker_FinalizeDestroysClientFeedbackAndLeavesStaffFeedback(t *testing.T) {
	db := testdb.New(t)
	const portalUID = "portal-finalize-feedback"
	practiceID, staffID := newOwnedPractice(t, db, "owner-finalize-feedback")
	markPendingDeletion(t, db, practiceID, time.Now())
	clientID := seedClient(t, db, practiceID)
	testdb.SeedPortalAccount(t, db, portalUID, portalUID+"@example.test")
	testdb.AttachPortalUser(t, db, portalUID, clientID)

	const feedbackColumns = `id, kind, text, page_url, route_id, app_build, screen_width, browser`
	const feedbackValues = `gen_random_uuid(), 'not_working', 'what she typed', '/x', '/x', 'abc1234', 390, 'Safari 18'`
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO feedback (`+feedbackColumns+`, portal_account, practice_id, client_id, issue_number, sent_at)
		 VALUES (`+feedbackValues+`, $1, $2, $3, 61, now()),
		        (`+feedbackValues+`, $1, NULL, NULL, 62, now())`,
		portalUID, practiceID, clientID,
	); err != nil {
		t.Fatalf("seed client feedback: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO feedback (`+feedbackColumns+`, staff_id, practice_id, roles, issue_number, sent_at)
		 VALUES (`+feedbackValues+`, $1, $2, '{owner}', 63, now())`,
		staffID, practiceID,
	); err != nil {
		t.Fatalf("seed staff feedback: %v", err)
	}

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	if n := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM feedback WHERE portal_account IS NOT NULL`); n != 0 {
		t.Fatalf("the Client's pieces of Feedback = %d, want 0 -- the Deletion reaches them through her Erasure", n)
	}
	if n := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM feedback WHERE staff_id = $1 AND issue_number = 63`, staffID); n != 1 {
		t.Fatalf("the Staff member's pieces of Feedback = %d, want 1 -- a Practice's Deletion leaves Staff Feedback in place", n)
	}
	closes := testdb.Column[int64](t, db.Admin,
		`SELECT issue_number FROM feedback_issue_outbox WHERE act = 'close_erased' AND status = 'pending' ORDER BY issue_number`)
	if len(closes) != 2 || closes[0] != 61 || closes[1] != 62 {
		t.Fatalf("close jobs = %v, want [61 62] -- one per Client piece, none for the Staff piece", closes)
	}
}

func TestWorker_FinalizeSkipsWhenNoLongerPending(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-restored")
	// No markPendingDeletion call: restored before finalization ran.
	runActTo(t, db, practiceID, "finalize", &mail.FakeSender{}, restoredSkip)

	if practiceDeletedAt(t, db, practiceID) != nil {
		t.Fatal("deleted_at set despite the Practice no longer being pending")
	}
}

func TestWorker_FinalizeDoesNotDoubleEraseAnAlreadyErasedClient(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-already-erased")
	markPendingDeletion(t, db, practiceID, time.Now())
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name, erased_at, erased_by_kind) VALUES ($1, 'Erased Client', now(), 'system')`, practiceID,
	); err != nil {
		t.Fatalf("seed already-erased client: %v", err)
	}

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	var scope struct {
		ClientsErased    int `json:"clientsErased"`
		CreditsForfeited int `json:"creditsForfeited"`
	}
	if err := json.Unmarshal([]byte(finalizedActivity(t, db, "diff::text", practiceID)), &scope); err != nil {
		t.Fatalf("unmarshal diff: %v", err)
	}
	if scope.ClientsErased != 0 {
		t.Fatalf("ClientsErased = %d, want 0 (the already-erased Client was not re-erased)", scope.ClientsErased)
	}
}

func TestWorker_ReminderNamesThePracticesDay(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-day")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	markPendingDeletion(t, db, practiceID, time.Date(2037, 3, 14, 2, 0, 0, 0, time.UTC))

	sender := &mail.FakeSender{}
	runAct(t, db, practiceID, "reminder", sender)

	if sent := sender.Sent(); len(sent) != 1 || !strings.Contains(sent[0].Text, "deleted on March 13, 2037") {
		t.Fatalf("sent = %+v, want the New York day", sent)
	}
}

// #4623: the last mail before a Deletion says what the Delete screen and the
// Privacy Policy say: what is erased, and what stays closed to the Practice.
func TestWorker_ReminderSaysWhatIsErasedAndWhatStays(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-stays")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	markPendingDeletion(t, db, practiceID, time.Now())
	testdb.Exec(t, db, `INSERT INTO flag_practices (flag_key, practice_id) VALUES ($1, $2)`, flag.MedicaidBilling.Key(), practiceID)

	sender := &mail.FakeSender{}
	runAct(t, db, practiceID, "reminder", sender)

	sent := sender.Sent()
	if len(sent) != 1 {
		t.Fatalf("sent %d mails, want 1", len(sent))
	}
	for _, want := range []string{
		"everything kept for Medicaid Claims",
		"Visits and Visit notes, plans, Messages and files, Contracts, Invoices and Payments will stay with DoulaCloud",
		"nobody at your Practice will be able to open them again",
	} {
		if !strings.Contains(sent[0].Text, want) {
			t.Errorf("mail = %q, want it to say %q", sent[0].Text, want)
		}
	}
}

// A Practice that Medicaid billing was never on for has no Claims to be told of.
func TestWorker_ReminderSaysNothingOfClaimsWithMedicaidBillingOff(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-no-claims")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	markPendingDeletion(t, db, practiceID, time.Now())

	sender := &mail.FakeSender{}
	runAct(t, db, practiceID, "reminder", sender)

	sent := sender.Sent()
	if len(sent) != 1 || strings.Contains(sent[0].Text, "Medicaid") ||
		!strings.Contains(sent[0].Text, "personal details will be erased, and any unspent Credits will be lost") {
		t.Fatalf("sent = %+v, want one mail with no word on Claims", sent)
	}
}

func TestWorker_ReminderFailsItsOwnRowForAZoneThatWillNotLoad(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-reminder-zone")
	markPendingDeletion(t, db, practiceID, time.Now().Add(7*24*time.Hour))
	testdb.SetPracticeTimezone(t, db, practiceID, "Nowhere/Atlantis")

	sender := &mail.FakeSender{}
	runActTo(t, db, practiceID, "reminder", sender, "pending")

	if n := len(sender.Sent()); n != 0 {
		t.Fatalf("mails sent = %d, want none", n)
	}
	if _, attempts := pendingOutboxRow(t, db, practiceID, "reminder"); attempts != 1 {
		t.Fatalf("attempts = %d, want 1", attempts)
	}
}
