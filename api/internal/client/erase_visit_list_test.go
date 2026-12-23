package client_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
)

// TestEraseHandler_DeletesTheListForAVisit proves erasure takes every item on
// the Client's list (#3934), whoever added it, counts them, and leaves another
// Client's alone.
func TestEraseHandler_DeletesTheListForAVisit(t *testing.T) {
	e := newEraseEnv(t)
	engagementID := e.activeEngagement()
	_, others := testdb.SeedEngagement(t, e.DB, e.Practice.ID)
	testdb.SeedVisitListItem(t, e.DB, engagementID, "The car seat")
	e.Exec(`UPDATE visit_list_items SET added_by_staff_id = $2 WHERE id = $1`, testdb.SeedVisitListItem(t, e.DB, engagementID, "Night feeds"), e.Staff.ID)
	testdb.SeedVisitListItem(t, e.DB, others, "Someone else's")

	e.erase()

	var scope struct {
		VisitListItems int `json:"visitListItems"`
	}
	e.readErasureScope(&scope)
	if scope.VisitListItems != 2 {
		t.Fatalf("erasureScope.visitListItems = %d, want 2", scope.VisitListItems)
	}
	if left := testdb.Scalar[string](t, e.DB.Admin, `SELECT string_agg(body, ',') FROM visit_list_items`); left != "Someone else's" {
		t.Fatalf("items left = %q, want only the other Client's", left)
	}
}
