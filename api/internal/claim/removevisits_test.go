package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const subscriberGone = "Subscriber not eligible"

func newEnvWithSuperbills(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.AlsoMounting(fixture.Routes(superbill.Mount)))
}

func (e *env) tricareFromVisitDay() {
	e.T.Helper()
	e.Exec(`UPDATE payer_periods SET effective_to = $2::date - 1 WHERE engagement_id = $1 AND effective_to IS NULL`, e.Engagement.ID, visitDay)
	e.payer("tricare", "", visitDay, false)
}

func (e *env) removeVisits(claimID string) claim.RemoveVisitsResponse {
	e.T.Helper()
	return reqtest.Expect[claim.RemoveVisitsResponse](e.T, http.MethodPost, e.base()+"/"+claimID+"/remove-visits", http.StatusOK, e.SignedIn)
}

func (e *env) removeRefused(claimID string, want int, who reqtest.Option) string {
	e.T.Helper()
	return reqtest.Expect[struct {
		Message string `json:"message"`
	}](e.T, http.MethodPost, e.base()+"/"+claimID+"/remove-visits", want, who).Message
}

func (e *env) superbillDates() []string {
	e.T.Helper()
	var dates []string
	for _, l := range reqtest.Expect[superbill.DraftView](e.T, http.MethodPost, e.PracticeURL("/engagements/"+e.Engagement.ID+"/superbills"), http.StatusCreated, e.SignedIn).Lines {
		dates = append(dates, l.ServiceDate)
	}
	return dates
}

func TestRemoveVisits_AVisitNoClaimCanCarryGoesToASuperbillAndWhatWasSentStays(t *testing.T) {
	for name, tc := range noPaymentStanding {
		t.Run(name, func(t *testing.T) {
			e := newEnvWithSuperbills(t)
			v := tc.claim(e)
			visitID := v.Lines[0].VisitID
			if v.Removable != nil {
				t.Fatalf("removable = %+v while its Payer covers the Visit", v.Removable)
			}
			e.tricareFromVisitDay()

			got := e.read(v.ClaimID)
			if r := got.Removable; r == nil || r.WithdrawFirst || len(r.Visits) != 1 ||
				r.Visits[0] != (claim.RemovableVisit{ServiceDate: visitDay, PayerKind: engagement.PayerTricare}) {
				t.Fatalf("removable = %+v", r)
			}

			if gone := e.removeVisits(v.ClaimID).ClaimDeleted; gone != (tc.sent == 0) {
				t.Fatalf("claim deleted = %v", gone)
			}

			if n := testdb.Scalar[int](t, e.DB.Admin, keptOnRecord, v.ClaimID); n != tc.sent {
				t.Fatalf("sent versions on record = %d, want %d", n, tc.sent)
			}
			if dates := e.superbillDates(); len(dates) != 1 || dates[0] != visitDay {
				t.Fatalf("superbill lines = %v, want the Visit", dates)
			}
			if tc.sent == 0 {
				reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+v.ClaimID, http.StatusNotFound, e.SignedIn)
				if e.activityCount("claim_draft_deleted") != 1 {
					t.Fatal("the deleted draft is not in Activity")
				}
				return
			}
			old := e.read(v.ClaimID)
			if st := old.ClaimStatus; st.State != claim.StateClosed || st.Label != "Closed" || st.Reason == "" || st.Action != nil {
				t.Fatalf("the Claim stands as %+v", st)
			}
			if l := old.Lines[0]; old.Status != claim.StatusFrozen || old.Removable != nil || l.VisitID != visitID || !l.IsRemoved || l.NowOnClaimID != nil {
				t.Fatalf("the Claim reads %+v", old)
			}
			if e.activityCount("claim_visits_removed") != 1 {
				t.Fatal("the removal is not in Activity")
			}
			if message := e.removeRefused(v.ClaimID, http.StatusConflict, e.SignedIn); message != claim.MsgNothingToRemove {
				t.Fatalf("a repeat = %q", message)
			}
		})
	}
}

func TestRemoveVisits_OnlyTheVisitsNoPayerCoversLeave(t *testing.T) {
	e := newEnvWithSuperbills(t)
	kept, leaves := e.visit(priorDay, 45), e.visit(visitDay, 45)
	v := e.draft(kept, leaves)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.acknowledge(v.PatientControlNumber, rejected(subscriberGone))
	e.Exec(`UPDATE payer_periods SET effective_to = $2 WHERE engagement_id = $1`, e.Engagement.ID, priorDay)

	if r := e.read(v.ClaimID).Removable; r == nil || len(r.Visits) != 1 || r.Visits[0] != (claim.RemovableVisit{ServiceDate: visitDay}) {
		t.Fatalf("removable = %+v, want the one day with no Payer", r)
	}
	e.removeVisits(v.ClaimID)

	got := e.read(v.ClaimID)
	if !offers(got.ClaimStatus, claim.ActionRefile) || got.Lines[0].IsRemoved || !got.Lines[1].IsRemoved {
		t.Fatalf("claim = %+v", got)
	}
	e.act(v.ClaimID, "refile", http.StatusOK)
	left := e.read(v.ClaimID)
	e.wantCodes(left)
	if len(left.Lines) != 1 || left.Lines[0].VisitID != kept {
		t.Fatalf("lines left = %+v", left.Lines)
	}
	if dates := e.superbillDates(); len(dates) != 1 || dates[0] != visitDay {
		t.Fatalf("superbill lines = %v", dates)
	}
}

func TestRemoveVisits_ADraftKeepsTheVisitsItCanStillBill(t *testing.T) {
	e := newEnv(t)
	kept, leaves := e.visit(priorDay, 45), e.visit(visitDay, 45)
	v := e.draft(kept, leaves)
	e.tricareFromVisitDay()

	if e.removeVisits(v.ClaimID).ClaimDeleted {
		t.Fatal("a draft with a Visit left was deleted")
	}

	got := e.read(v.ClaimID)
	e.wantCodes(got)
	if len(got.Lines) != 1 || got.Lines[0].VisitID != kept || e.heldVisits(leaves) != 0 || e.activityCount("claim_visits_removed") != 1 {
		t.Fatalf("draft = %+v", got)
	}
}

func TestRemoveVisits_APaidClaimIsWithdrawnFirst(t *testing.T) {
	e := newEnvWithSuperbills(t)
	v := e.partlyPaid()
	e.tricareFromVisitDay()

	if r := e.read(v.ClaimID).Removable; r == nil || !r.WithdrawFirst {
		t.Fatalf("removable = %+v, want the withdrawal named first", r)
	}
	if message := e.removeRefused(v.ClaimID, http.StatusConflict, e.SignedIn); message != claim.MsgWithdrawBeforeRemove {
		t.Fatalf("refusal = %q", message)
	}

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	e.acknowledge(e.lastSubmission().PatientControlNumber, accepted())
	if dates := e.superbillDates(); len(dates) != 1 {
		t.Fatalf("superbill lines = %v, want the Visit the withdrawal freed", dates)
	}
}

func TestRemoveVisits_IsRefusedWhileThePayerHasTheClaimAndToAnyoneElse(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())
	e.tricareFromVisitDay()

	if r := e.read(v.ClaimID).Removable; r != nil {
		t.Fatalf("removable = %+v while the payer has the Claim", r)
	}
	if message := e.removeRefused(v.ClaimID, http.StatusConflict, e.SignedIn); message != claim.MsgNothingToRemove {
		t.Fatalf("refusal = %q", message)
	}
	e.removeRefused(noSuchID, http.StatusNotFound, e.SignedIn)
	e.removeRefused(v.ClaimID, http.StatusForbidden, e.As(e.Colleague()))
	nobody := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
	nobody.removeRefused(noSuchID, http.StatusForbidden, nobody.SignedIn)
}
