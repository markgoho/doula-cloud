package clientauth_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func readSession(t *testing.T, db *testdb.DB, identityUID string) clientauth.SessionResponse {
	t.Helper()
	srv, session := newSessionServer(t, db, identityUID)
	defer srv.Close()

	resp := getSession(t, srv, session)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	return reqtest.Decode[clientauth.SessionResponse](t, resp)
}

// #3586: the chooser tells two Engagements apart by the kind of care and the
// due date, and never once a birth outcome is recorded. A loss must leave no
// kind and no due date,
// and no field that could carry one, on the wire.
func TestSessionHandler_KindAndDueDateOnlyWhileABabyIsExpected(t *testing.T) {
	db := testdb.New(t)
	const identityUID = portalaccount.Prefix + "due-date-client"
	practiceID := testdb.SeedPractice(t, db, "Test Practice")
	clientID, expecting := testdb.SeedEngagementInStatus(t, db, practiceID, "Test Client", "client@example.com", "active")
	testdb.SeedPortalUser(t, db, identityUID, clientID)
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE engagements SET due_date = '2027-03-04' WHERE id = $1`, expecting); err != nil {
		t.Fatalf("set due date: %v", err)
	}
	var ended string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, status, kind, due_date)
		 VALUES ($1, $2, 'active', 'birth', '2026-09-09') RETURNING id`,
		clientID, practiceID,
	).Scan(&ended); err != nil {
		t.Fatalf("seed second engagement: %v", err)
	}
	db.ExecCorrectingOutcome(t, `UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = '2026-08-01'::date WHERE id = $1`, ended)

	out := readSession(t, db, identityUID)
	if len(out.Engagements) != 2 {
		t.Fatalf("engagements = %+v, want 2", out.Engagements)
	}
	for _, e := range out.Engagements {
		switch e.EngagementID {
		case expecting:
			if e.DueDate == nil || *e.DueDate != "2027-03-04" {
				t.Fatalf("expected Engagement dueDate = %v, want 2027-03-04", e.DueDate)
			}
			if e.Kind == nil || *e.Kind != engagementkind.Birth {
				t.Fatalf("expected Engagement kind = %v, want birth", e.Kind)
			}
		case ended:
			if e.Kind != nil {
				t.Fatalf("an Engagement with a recorded outcome carries kind %q, want none", *e.Kind)
			}
			if e.DueDate != nil {
				t.Fatalf("an Engagement with a recorded outcome carries dueDate %q, want none", *e.DueDate)
			}
		default:
			t.Fatalf("unexpected engagement %q", e.EngagementID)
		}
	}
}
