package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) hold() client.Hold {
	e.T.Helper()
	return reqtest.Expect[client.Hold](e.T, http.MethodGet, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure-hold"), http.StatusOK, e.SignedIn)
}

func (e *env) eraseHeldOpenEnded() {
	e.T.Helper()
	if held := e.eraseClient().Held; held == nil || held.Until != nil || !held.AwaitingPayment || held.OpenReason != client.OpenMailingUnrecorded {
		e.T.Fatalf("held = %+v, want a hold with no end", held)
	}
}

func TestErasure_HoldsAClaimWhoseAnswerWaitsUntilItsMailingIsRecorded(t *testing.T) {
	e := newErasableEnv(t)
	v := e.lateDraft()
	e.payerSpells(payersName.FirstName, payersName.LastName, payersBirth, today)
	e.remitOn(answeredDay, "TRN-E1", paying(v.PatientControlNumber, 8437, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "999", Description: msgEdits}))

	e.eraseHeldOpenEnded()

	hold := e.hold()
	if hold.OpenReason != client.OpenMailingUnrecorded {
		t.Fatalf("open reason = %q, want the mailing", hold.OpenReason)
	}
	if f := hold.Fields; f == nil || *f.FamilyName != heldFamily || *f.DateOfBirth != heldBirth || *f.AddressPostalCode != heldZIP ||
		!slices.Equal(hold.MemberIDs, []string{heldMember}) || len(hold.PayerSpellings) != 1 || *hold.PayerSpellings[0].FamilyName != payersName.LastName {
		t.Fatalf("hold = %+v, want what a sent Claim holds", hold)
	}
	if e.filesKeptAsReceived() != 1 {
		t.Fatal("the answer's file was emptied")
	}
	e.wantWords(1)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure-hold/finish"), http.StatusConflict, e.SignedIn)

	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid || st.AnswerWaits {
		t.Fatalf("status = %+v, want the answer applied", st)
	}
	if entry := e.wantClearEntry("claim_mailed", v.ClaimID, e.Staff.ID); !strings.Contains(entry, `"answerFileIds": ["`) {
		t.Fatalf("mailing entry = %s, want it to name the answer it let through", entry)
	}
	if hold = e.hold(); hold.Until == nil || *hold.Until != "2033-06-09" || hold.OpenReason != "" || !slices.Equal(hold.MemberIDs, []string{heldMember}) {
		t.Fatalf("hold = %+v, want six years from the day it was mailed", hold)
	}
}

func TestErasure_ACorrectionWhoseAnswerWaitsTakesTheEndOffTheHold(t *testing.T) {
	e := newErasableEnv(t)
	v := e.lateCorrection()
	e.acknowledge(v.PatientControlNumber, accepted())

	e.eraseHeldOpenEnded()
}

func TestErasure_HoldsTheMemberIDOfThePayerTheAnsweredDraftIsBilledTo(t *testing.T) {
	e := newErasableEnv(t)
	v := e.lateDraft()
	e.Exec(`UPDATE payer_periods SET effective_from = '2027-03-11'`)
	e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from, effective_to)
	        SELECT practice_id, engagement_id, kind, jurisdiction, plan, 'CD67890E', sex, '2027-01-01', '2027-03-10' FROM payer_periods`)
	e.acknowledge(v.PatientControlNumber, accepted())

	e.eraseHeldOpenEnded()

	if ids := e.hold().MemberIDs; !slices.Equal(ids, []string{"CD67890E"}) {
		t.Fatalf("member IDs = %v, want the one on the day of the Visit", ids)
	}
}

func TestErasure_ASecondCopyOfAPaymentTakesNoEndOffTheHold(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sent()
	e.remit("TRN-E2", paying(v.PatientControlNumber, 9375))
	e.remit("TRN-E2", paying(v.PatientControlNumber, 9375))
	if e.count("claim_files") != 2 || e.count("claim_payments") != 1 {
		t.Fatal("want one payment in two files")
	}

	if held := e.eraseClient().Held; held == nil || held.Until == nil || held.AwaitingPayment {
		t.Fatalf("held = %+v, want an end", held)
	}
}

func TestWaiting_AnAnswerIsNotKeptWhileItsClientIsBeingErased(t *testing.T) {
	e := newErasableEnv(t)
	v := e.lateDraft()
	erasure, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = erasure.Rollback() }()
	if _, err := erasure.ExecContext(t.Context(), `SELECT 1 FROM claims WHERE id = $1 FOR UPDATE`, v.ClaimID); err != nil {
		t.Fatal(err)
	}
	delivered := make(chan struct{})
	go func() {
		defer close(delivered)
		e.remitOn(answeredDay, "TRN-E3", paying(v.PatientControlNumber, 5000))
	}()
	for testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`) == 0 {
		select {
		case <-delivered:
			t.Fatal("the answer was kept without waiting for the Erasure")
		case <-time.After(10 * time.Millisecond):
		}
	}
	if err := erasure.Commit(); err != nil {
		t.Fatal(err)
	}
	<-delivered
	if e.count("claim_files") != 1 {
		t.Fatal("the answer was not kept")
	}
}
