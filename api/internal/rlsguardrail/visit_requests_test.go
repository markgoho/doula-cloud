package rlsguardrail_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// TestRLS_GuardrailVisitRequestsBothTiersAndFailClosed proves a Visit Request
// (00271, #3685) is read through its Practice and through the Client the
// Engagement belongs to, and by nobody else: another Practice and another
// Client see nothing, and neither session variable set sees nothing.
func TestRLS_GuardrailVisitRequestsBothTiersAndFailClosed(t *testing.T) {
	db := testdb.New(t)
	practiceA, clientA, engagementA := seedEngagementAt(t, db, "Guardrail Visit Requests A")
	practiceB, clientB, engagementB := seedEngagementAt(t, db, "Guardrail Visit Requests B")
	requestA := testdb.SeedVisitRequest(t, db, engagementA)
	requestB := testdb.SeedVisitRequest(t, db, engagementB)

	if !visibleAs(t, db, "visit_requests", testdb.Practice(practiceA), requestA) || !visibleAs(t, db, "visit_requests", testdb.Practice(practiceB), requestB) {
		t.Fatal("a Practice could not see its own Client's request")
	}
	if visibleAs(t, db, "visit_requests", testdb.Practice(practiceB), requestA) || visibleAs(t, db, "visit_requests", testdb.Practice(practiceA), requestB) {
		t.Fatal("a Practice saw another Practice's request")
	}
	if !visibleAs(t, db, "visit_requests", testdb.Client(clientA), requestA) || !visibleAs(t, db, "visit_requests", testdb.Client(clientB), requestB) {
		t.Fatal("a Client could not see her own request")
	}
	if visibleAs(t, db, "visit_requests", testdb.Client(clientB), requestA) || visibleAs(t, db, "visit_requests", testdb.Client(clientA), requestB) {
		t.Fatal("a Client saw another Client's request")
	}
	if count := testdb.Scalar[int](t, db.App, `SELECT count(*) FROM visit_requests`); count != 0 {
		t.Fatalf("expected 0 rows with no session variables set (fail closed), got %d", count)
	}
}

// TestRLS_GuardrailVisitRequestsAClientCannotWriteForAnotherClient proves the
// Client tier's policy checks the row it writes, not only the row it reads.
func TestRLS_GuardrailVisitRequestsAClientCannotWriteForAnotherClient(t *testing.T) {
	db := testdb.New(t)
	practiceA, _, _ := seedEngagementAt(t, db, "Guardrail Visit Requests Write A")
	_, clientB, engagementB := seedEngagementAt(t, db, "Guardrail Visit Requests Write B")
	tx := db.BeginAs(t, testdb.Client(clientB))
	defer func() { _ = tx.Rollback() }()

	_, err := tx.ExecContext(t.Context(),
		`INSERT INTO visit_requests (practice_id, engagement_id, days, requested_at)
		 VALUES ($1, $2, ARRAY[current_date], now())`, practiceA, engagementB)

	if err == nil {
		t.Fatal("a Client wrote a request naming another Practice's id, want the policy's refusal")
	}
}

// TestGrant_VisitRequestsHasNoDelete proves visit_requests holds SELECT,
// INSERT and UPDATE but no DELETE grant for app_runtime: a request ends by a
// state change, and the row is the record of who asked and who answered.
func TestGrant_VisitRequestsHasNoDelete(t *testing.T) {
	db := testdb.New(t)
	_, _, engagementID := seedEngagementAt(t, db, "Grant Visit Requests Practice")
	requestID := testdb.SeedVisitRequest(t, db, engagementID)

	if _, err := db.App.ExecContext(t.Context(), `DELETE FROM visit_requests WHERE id = $1`, requestID); err == nil {
		t.Fatal("expected DELETE on visit_requests to be rejected, got no error")
	} else if !strings.Contains(err.Error(), "permission denied") {
		t.Fatalf("expected a permission-denied error, got: %v", err)
	}
}
