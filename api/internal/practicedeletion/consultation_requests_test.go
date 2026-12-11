package practicedeletion_test

import (
	"encoding/json/v2"
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/testdb"
)

// receive stores one request through the public door, which also queues the
// Owner's notification: the outbox row a deletion has to remove first.
func receive(t *testing.T, db *testdb.DB, slug, name string) string {
	t.Helper()
	if got := testdb.Scalar[string](t, db.Admin,
		`SELECT consultation_request_receive($1, $2, $3, NULL, $4, now())`,
		slug, name, name+"@example.test", "a message from "+name); got != "stored" {
		t.Fatalf("receive %s = %q, want stored", name, got)
	}
	return testdb.Scalar[string](t, db.Admin, `SELECT id FROM consultation_requests WHERE name = $1`, name)
}

func openRequestLink(t *testing.T, db *testdb.DB, practiceID, slug string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET slug = $2 WHERE id = $1`, practiceID, slug); err != nil {
		t.Fatalf("set slug: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'live')`, practiceID); err != nil {
		t.Fatalf("open the request link: %v", err)
	}
}

func requestsAt(t *testing.T, db *testdb.DB, practiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM consultation_requests WHERE practice_id = $1`, practiceID)
}

func TestWorker_FinalizeDeletesTheRequestsThatWereNeverAddedAndKeepsTheOnesThatWere(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-requests")
	otherID, _ := newOwnedPractice(t, db, "owner-finalize-requests-other")
	openRequestLink(t, db, practiceID, "finalize-requests")
	openRequestLink(t, db, otherID, "finalize-requests-other")

	receive(t, db, "finalize-requests", "waiting")
	dismissed := receive(t, db, "finalize-requests", "dismissed")
	added := receive(t, db, "finalize-requests", "added")
	foreign := receive(t, db, "finalize-requests-other", "foreign")
	staffID := testdb.Scalar[string](t, db.Admin, `SELECT staff_id FROM practice_memberships WHERE practice_id = $1`, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE consultation_requests
		    SET state = 'dismissed', decided_at = now(), decided_by_staff_id = $2, dismissal_reason = 'duplicate',
		        details_removed_at = now(), name = NULL, email = NULL, phone = NULL, message = NULL, dedupe_digest = NULL
		  WHERE id = $1`, dismissed, staffID); err != nil {
		t.Fatalf("dismiss: %v", err)
	}
	clientID := seedClient(t, db, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE consultation_requests
		    SET state = 'added', decided_at = now(), decided_by_staff_id = $2, client_id = $3,
		        name = NULL, email = NULL, phone = NULL, dedupe_digest = NULL
		  WHERE id = $1`, added, staffID, clientID); err != nil {
		t.Fatalf("add: %v", err)
	}
	if got := requestsAt(t, db, practiceID); got != 3 {
		t.Fatalf("seeded %d requests, want 3", got)
	}
	markPendingDeletion(t, db, practiceID, time.Now())

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	if got := requestsAt(t, db, practiceID); got != 1 {
		t.Fatalf("requests left at the deleted Practice = %d, want only the one added as a Client", got)
	}
	if got := testdb.Scalar[string](t, db.Admin, `SELECT id FROM consultation_requests WHERE practice_id = $1`, practiceID); got != added {
		t.Fatalf("the request that survived is %s, want the added one %s", got, added)
	}
	if message := testdb.Scalar[*string](t, db.Admin, `SELECT message FROM consultation_requests WHERE id = $1`, added); message != nil {
		t.Fatalf("the added request kept its message %q after its Client was erased", *message)
	}
	if got := testdb.Scalar[int](t, db.Admin,
		`SELECT count(*) FROM consultation_request_outbox o JOIN consultation_requests r ON r.id = o.request_id WHERE r.practice_id = $1 AND r.id <> $2`,
		practiceID, added); got != 0 {
		t.Fatalf("notification rows left for deleted requests = %d, want none", got)
	}
	if got := requestsAt(t, db, otherID); got != 1 {
		t.Fatalf("another Practice's requests = %d, want it untouched", got)
	}
	if got := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM consultation_request_outbox WHERE request_id = $1`, foreign); got != 1 {
		t.Fatalf("another Practice's notification rows = %d, want 1", got)
	}

	var scope struct {
		ConsultationRequestsDeleted int `json:"consultationRequestsDeleted"`
	}
	if err := json.Unmarshal([]byte(finalizedActivity(t, db, "diff::text", practiceID)), &scope); err != nil {
		t.Fatal(err)
	}
	if scope.ConsultationRequestsDeleted != 2 {
		t.Fatalf("finalized diff counts %d requests deleted, want 2", scope.ConsultationRequestsDeleted)
	}
}

func TestTheDeleteDoorRefusesAPracticeThatIsNotPendingDeletion(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-door-refusal")
	openRequestLink(t, db, practiceID, "door-refusal")
	receive(t, db, "door-refusal", "keeper")

	tx, err := db.App.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(t.Context(), `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.ExecContext(t.Context(), `SELECT consultation_requests_delete_unconverted()`); err == nil {
		t.Fatal("the delete door ran for an active Practice, want a refusal")
	}
	_ = tx.Rollback()
	if got := requestsAt(t, db, practiceID); got != 1 {
		t.Fatalf("requests = %d after a refused delete, want 1", got)
	}

	noPractice, err := db.App.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = noPractice.Rollback() }()
	if _, err := noPractice.ExecContext(t.Context(), `SELECT consultation_requests_delete_unconverted()`); err == nil {
		t.Fatal("the delete door ran with no Practice in the session, want a refusal")
	}
}
