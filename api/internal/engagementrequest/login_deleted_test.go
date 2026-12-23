package engagementrequest_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func TestDeletedLogin_ARequestStillWaitsOpensAndIsDecided(t *testing.T) {
	decisions := map[string]func(*env, string){
		"approved": func(e *env, requestID string) { e.approve(requestID) },
		"refused": func(e *env, requestID string) {
			reqtest.ExpectStatus(e.T, http.MethodPost, e.requestURL(requestID, "/refuse"), http.StatusOK, e.SignedIn,
				reqtest.JSON(engagementrequest.RefuseRequest{Reason: "already has a doula elsewhere"}))
		},
	}
	for name, decide := range decisions {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Owner()), funded)
			gone := e.Colleague()
			requestID := e.pending(gone)
			e.DeleteLogin(gone)

			waiting := e.list("").Items
			if len(waiting) != 1 || waiting[0].RequestID != requestID || waiting[0].RequestedByName != activity.DepartedStaffName {
				t.Fatalf("waiting = %+v, want the request from %q", waiting, activity.DepartedStaffName)
			}
			if out := e.detail(requestID); out.RequestedBy != gone.ID || out.RequestedByName != activity.DepartedStaffName {
				t.Fatalf("requester = %s/%s, want %s/%s", out.RequestedBy, out.RequestedByName, gone.ID, activity.DepartedStaffName)
			}

			decide(e, requestID)

			if row := readRequest(t, e.DB, requestID); row.state != name {
				t.Fatalf("state = %q, want %q", row.state, name)
			}
		})
	}
}
