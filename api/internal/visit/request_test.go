package visit_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

const noSuchRequest = "00000000-0000-4000-8000-000000000000"

func (e *env) requestState(requestID string) (state string, visitID *string) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT state::text, visit_id::text FROM visit_requests WHERE id = $1`, requestID).Scan(&state, &visitID); err != nil {
		e.T.Fatalf("read request: %v", err)
	}
	return state, visitID
}

func TestCreateHandler_AVisitCanAnswerTheClientsWaitingRequest(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)

	out := e.create(visit.CreateRequest{VisitRequestID: &requestID})

	state, visitID := e.requestState(requestID)
	if state != "added" || visitID == nil || *visitID != out.VisitID {
		t.Fatalf("request = %s visit %v, want added with the new Visit %s", state, visitID, out.VisitID)
	}
	var ended string
	if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT ended_by_staff_id::text FROM visit_requests WHERE id = $1`, requestID).Scan(&ended); err != nil || ended != e.Staff.ID {
		t.Fatalf("answered by %q (%v), want %s", ended, err, e.Staff.ID)
	}
}

func TestCreateHandler_ARequestAlreadyAnsweredIsA409AndAddsNoVisit(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	e.create(visit.CreateRequest{VisitRequestID: &requestID})

	got := apierrtest.Expect(t, http.MethodPost, e.visitsURL(""), http.StatusConflict, e.SignedIn, reqtest.JSON(visit.CreateRequest{VisitRequestID: &requestID}))

	if got.Code != apierr.CodeVisitRequestNotWaiting {
		t.Fatalf("error = %+v", got)
	}
	if n := countVisits(t, e.DB, e.Engagement.ID); n != 1 {
		t.Fatalf("visits = %d, want 1", n)
	}
}

func TestCreateHandler_ARequestOnAnotherEngagementOrNotAUUIDAddsNothing(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	other := e.AnotherEngagement()
	elsewhere := testdb.SeedVisitRequest(t, e.DB, other.ID)
	malformed := notAUUID

	e.refuseCreate(visit.CreateRequest{VisitRequestID: &elsewhere}, http.StatusNotFound)
	missing := noSuchRequest
	e.refuseCreate(visit.CreateRequest{VisitRequestID: &missing}, http.StatusNotFound)
	e.refuseCreate(visit.CreateRequest{VisitRequestID: &malformed}, http.StatusBadRequest)

	if state, _ := e.requestState(elsewhere); state != "waiting" {
		t.Fatalf("another Engagement's request is %s, want waiting", state)
	}
}
