package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func (e *env) eraseClient() client.ErasureResponse {
	e.T.Helper()
	return reqtest.Expect[client.ErasureResponse](e.T, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure"), http.StatusOK, e.SignedIn)
}

// lastArrival reads the newest claim_file_received entry's diff for key.
func (e *env) lastArrival(key string) *string {
	e.T.Helper()
	return testdb.Scalar[*string](e.T, e.DB.Admin,
		`SELECT diff ->> $1 FROM activity WHERE action = 'claim_file_received' ORDER BY created_at DESC, id DESC LIMIT 1`, key)
}

func (e *env) filesKeptAsReceived() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM claim_files WHERE raw IS NOT NULL`)
}

func TestRemittance_ForAClientErasedUnderAHoldIsAppliedAndItsFileKept(t *testing.T) {
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		client.Mount(g, ir)
		activityfeed.Mount(g)
	})))
	v := e.sent()
	if held := e.eraseClient().Held; held == nil || !held.AwaitingPayment {
		t.Fatalf("held = %+v, want a hold that waits for the payment", held)
	}

	e.remit("TRN-1", paying(v.PatientControlNumber, 9375))

	if paidOn := testdb.Scalar[*string](t, e.DB.Admin, `SELECT paid_on::text FROM claims WHERE id = $1`, v.ClaimID); paidOn == nil || *paidOn != paidDay {
		t.Errorf("paid_on = %v, want the payment recorded so the hold can end", paidOn)
	}
	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure-hold"), http.StatusOK, e.SignedIn)
	if hold.Until == nil || *hold.Until != "2033-03-20" {
		t.Errorf("hold = %+v, want six years from the day it was sent, two days after the payment's date", hold)
	}
	if n := e.filesKeptAsReceived(); n != 1 {
		t.Errorf("files kept as received = %d, want 1 under the hold", n)
	}
	if erased := e.lastArrival("fileErased"); erased == nil || *erased != "false" {
		t.Errorf("fileErased = %v, want the entry in the clear saying false", erased)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/activity?engagement="+e.Engagement.ID), http.StatusOK, e.SignedIn)
}

func TestRemittance_ForAClientWhoseHoldIsFinishedIsAppliedAndItsFileErasedOnArrival(t *testing.T) {
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(client.Mount)))
	v := e.sent()
	e.eraseClient()
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`UPDATE client_erasure_holds SET finished_at = now(), finished_by = $1, given_name = NULL, family_name = NULL, preferred_name = NULL, date_of_birth = NULL,
		        address_line1 = NULL, address_line2 = NULL, address_locality = NULL, address_region = NULL, address_postal_code = NULL`, e.Staff.ID); err != nil {
		t.Fatal(err)
	}

	e.remit("TRN-1", paying(v.PatientControlNumber, 9375))

	if e.count("claim_payments") != 1 {
		t.Error("the remittance was not applied")
	}
	if n := e.filesKeptAsReceived(); n != 0 {
		t.Errorf("files kept as received = %d, want none once the hold is finished", n)
	}
	if erased := e.lastArrival("fileErased"); erased == nil || *erased != "true" {
		t.Errorf("fileErased = %v, want the entry to say the file was emptied", erased)
	}
}
