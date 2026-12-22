package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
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
		engagement.Mount(g, ir)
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
	if hold.Until == nil || *hold.Until != "2033-03-18" {
		t.Errorf("hold until = %v, want six years from the payment", hold.Until)
	}
	if n := e.filesKeptAsReceived(); n != 1 {
		t.Errorf("files kept as received = %d, want 1 under the hold", n)
	}
	if erased := e.lastArrival("fileErased"); erased == nil || *erased != "false" {
		t.Errorf("fileErased = %v, want the entry in the clear saying false", erased)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/engagements/"+e.Engagement.ID+"/activity"), http.StatusOK, e.SignedIn)
}

func TestRemittance_ForAClientErasedWithNothingHeldIsAppliedAndItsFileErasedOnArrival(t *testing.T) {
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(client.Mount)))
	v := e.sent()
	reversal := paying(v.PatientControlNumber, 0)
	reversal.StatusCode = "22"
	e.remit("TRN-1", reversal)
	if held := e.eraseClient().Held; held != nil {
		t.Fatalf("held = %+v, want nothing held for a reversed Claim", held)
	}

	e.remit("TRN-2", reversal)

	if e.count("claim_payments") != 2 {
		t.Error("the second remittance was not applied")
	}
	if n := e.filesKeptAsReceived(); n != 0 {
		t.Errorf("files kept as received = %d, want none for an erased Client", n)
	}
	if erased := e.lastArrival("fileErased"); erased == nil || *erased != "true" {
		t.Errorf("fileErased = %v, want the entry to say the file was emptied", erased)
	}
}
