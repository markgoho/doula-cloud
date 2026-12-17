package client_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
)

// TestEraseHandler_EmptiesTheNoteOnAVisitRequestAndCancelsOneStillWaiting
// proves erasure reaches what the Client typed into a Visit Request (#3685),
// ends a request still waiting, counts both on the erased row, and keeps the
// days she asked for.
func TestEraseHandler_EmptiesTheNoteOnAVisitRequestAndCancelsOneStillWaiting(t *testing.T) {
	e := newEraseEnv(t)
	engagementID := e.activeEngagement()
	answered := testdb.SeedVisitRequest(t, e.DB, engagementID, "2026-12-19")
	e.Exec(`UPDATE visit_requests SET note = 'Mornings', state = 'closed', ended_at = now(), ended_by_staff_id = $2 WHERE id = $1`, answered, e.Staff.ID)
	waiting := testdb.SeedVisitRequest(t, e.DB, engagementID, "2026-12-21")
	e.Exec(`UPDATE visit_requests SET note = 'After school pickup' WHERE id = $1`, waiting)

	e.erase()

	var scope struct {
		VisitRequests int `json:"visitRequests"`
	}
	e.readErasureScope(&scope)
	if scope.VisitRequests != 2 {
		t.Fatalf("erasureScope.visitRequests = %d, want 2", scope.VisitRequests)
	}
	if left := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM visit_requests WHERE engagement_id = $1 AND note IS NOT NULL`, engagementID); left != 0 {
		t.Fatalf("requests still carrying a note = %d, want 0", left)
	}
	if state := testdb.Scalar[string](t, e.DB.Admin, `SELECT state::text FROM visit_requests WHERE id = $1`, waiting); state != "canceled" {
		t.Fatalf("the waiting request is %s, want canceled", state)
	}
	if state := testdb.Scalar[string](t, e.DB.Admin, `SELECT state::text FROM visit_requests WHERE id = $1`, answered); state != "closed" {
		t.Fatalf("the answered request is %s, want it left as it was", state)
	}
	if days := testdb.Scalar[string](t, e.DB.Admin, `SELECT array_to_string(days, ',') FROM visit_requests WHERE id = $1`, waiting); days != "2026-12-21" {
		t.Fatalf("days = %q, want them kept", days)
	}
}
