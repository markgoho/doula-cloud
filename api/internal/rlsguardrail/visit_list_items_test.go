package rlsguardrail_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
)

const visitListItems = "visit_list_items"

// TestRLS_GuardrailVisitListItemsBothTiersAndFailClosed proves an item on the
// list for a Visit (#3934) is read through its Practice and its Client alone.
func TestRLS_GuardrailVisitListItemsBothTiersAndFailClosed(t *testing.T) {
	db := testdb.New(t)
	practiceA, clientA, engagementA := seedEngagementAt(t, db, "Guardrail Visit List A")
	practiceB, clientB, _ := seedEngagementAt(t, db, "Guardrail Visit List B")
	item := testdb.SeedVisitListItem(t, db, engagementA, "The car seat")

	if !visibleAs(t, db, visitListItems, testdb.Practice(practiceA), item) || !visibleAs(t, db, visitListItems, testdb.Client(clientA), item) {
		t.Fatal("the Practice or the Client could not read their own item")
	}
	if visibleAs(t, db, visitListItems, testdb.Practice(practiceB), item) || visibleAs(t, db, visitListItems, testdb.Client(clientB), item) {
		t.Fatal("another Practice or another Client read the item")
	}
	if count := testdb.Scalar[int](t, db.App, `SELECT count(*) FROM visit_list_items`); count != 0 {
		t.Fatalf("rows with no session variables = %d, want 0", count)
	}
}

// TestRLS_GuardrailVisitListItemsAClientWritesOnlyTheirOwnOpenOnes proves the
// database holds the Client to their own open items, whatever a handler does.
func TestRLS_GuardrailVisitListItemsAClientWritesOnlyTheirOwnOpenOnes(t *testing.T) {
	db := testdb.New(t)
	practiceA, clientA, engagementA := seedEngagementAt(t, db, "Guardrail Visit List Write A")
	_, clientB, engagementB := seedEngagementAt(t, db, "Guardrail Visit List Write B")
	staffID := testdb.SeedStaff(t, db, "visit-list-writer")
	open := testdb.SeedVisitListItem(t, db, engagementA, "The car seat")
	added := testdb.SeedVisitListItem(t, db, engagementA, "Night feeds")
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE visit_list_items SET added_by_staff_id = $2 WHERE id = $1`, added, staffID); err != nil {
		t.Fatalf("make it the Staff member's: %v", err)
	}

	writes := func(clientID, query string, args ...any) (int64, error) {
		tx := db.BeginAs(t, testdb.Client(clientID))
		defer func() { _ = tx.Rollback() }()
		res, err := tx.ExecContext(t.Context(), query, args...)
		if err != nil {
			return 0, err //nolint:wrapcheck // the test reads the policy's own refusal
		}
		return res.RowsAffected() //nolint:wrapcheck // as above
	}
	for _, c := range []struct {
		name, client, item string
		want               int64
	}{{"their own", clientA, open, 1}, {"a Staff member's", clientA, added, 0}, {"another Client's", clientB, open, 0}} {
		for _, query := range []string{`UPDATE visit_list_items SET body = 'x' WHERE id = $1`, `DELETE FROM visit_list_items WHERE id = $1`} {
			if got, err := writes(c.client, query, c.item); err != nil || got != c.want {
				t.Fatalf("%s on %s item wrote %d (%v), want %d", query, c.name, got, err, c.want)
			}
		}
	}

	const insert = `INSERT INTO visit_list_items (practice_id, engagement_id, body, added_at, added_by_staff_id) VALUES ($1, $2, 'x', now(), $3)`
	for name, args := range map[string][]any{
		"another Client's Engagement": {practiceA, engagementA, nil},
		"another Practice's id":       {practiceA, engagementB, nil},
	} {
		if _, err := writes(clientB, insert, args...); err == nil {
			t.Fatalf("a Client added an item with %s, want the policy's refusal", name)
		}
	}
	if _, err := writes(clientA, insert, practiceA, engagementA, staffID); err == nil {
		t.Fatal("a Client added an item in a Staff member's name, want the policy's refusal")
	}
}
