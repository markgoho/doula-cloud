package client_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func TestDeletedLogin_TheRecordKeepsItsRequestsAndSaysWhoJoinedIt(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	gone := e.Colleague(fixture.Admin())
	survivorID, absorbedID, _ := e.twoRecordsOfOneWoman("Nell Frost", kindPostpartum)
	reqtest.ExpectStatus(t, http.MethodPost, e.clientURL(absorbedID, "/merge"), http.StatusOK, e.As(gone),
		reqtest.JSON(client.MergeRequest{GivenName: "Nell Frost", OtherClientID: survivorID}))
	seedPendingRequest(t, e.DB, e.Practice.ID, survivorID, gone.ID, kindBirth)
	e.Exec(`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, state, decided_by, decided_at, reason)
		VALUES ($1, $2, 'birth', $3, 'refused', $3, now(), 'No Doula free')`, e.Practice.ID, survivorID, gone.ID)
	e.DeleteLogin(gone)

	out := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.clientURL(survivorID, ""), http.StatusOK, e.SignedIn)

	waiting, refused := out.Requests.Waiting, out.Requests.Refused
	if len(waiting) != 1 || waiting[0].RequestedBy != gone.ID || waiting[0].RequestedByName != activity.DepartedStaffName || waiting[0].DecidedByName != nil {
		t.Fatalf("waiting = %+v, want one from %q that nobody decided", waiting, activity.DepartedStaffName)
	}
	if len(refused) != 1 || refused[0].RequestedByName != activity.DepartedStaffName || refused[0].DecidedByName == nil || *refused[0].DecidedByName != activity.DepartedStaffName {
		t.Fatalf("refused = %+v, want one asked and refused by %q", refused, activity.DepartedStaffName)
	}
	if len(out.MergedFrom) != 1 || out.MergedFrom[0].MergedByName == nil || *out.MergedFrom[0].MergedByName != activity.DepartedStaffName {
		t.Fatalf("mergedFrom = %+v, want it joined by %q", out.MergedFrom, activity.DepartedStaffName)
	}
}
