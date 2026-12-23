package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	aNewDraft    = "a new draft"
	notTaken     = "not accepted by the payer"
	fidelisName  = "Fidelis Care"
	dayAfter     = "2027-03-11"
	priorDay     = "2027-03-09"
	keptOnRecord = `SELECT count(*) FROM claim_versions v JOIN claim_lines l ON l.version_id = v.id WHERE v.claim_id = $1 AND v.status = 'frozen'`
)

// fidelisFrom puts the Client on Fidelis Care from a day on, recorded after
// the Claim was drafted.
func (e *env) fidelisFrom(day string) {
	e.T.Helper()
	e.Exec(`UPDATE payer_periods SET effective_to = $2::date - 1 WHERE engagement_id = $1 AND effective_to IS NULL`, e.Engagement.ID, day)
	e.payer("medicaid_managed_care", planFidelis, day, true)
	e.enrollDoula(e.Staff.ID, planFidelis)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, live_from)
	        VALUES ($1, $2, 'remittance', 'live', now(), now(), '2027-01-02') ON CONFLICT DO NOTHING`, e.Practice.ID, planFidelis)
}

func (e *env) billNext(claimID string) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.base()+"/"+claimID+"/next-payer", http.StatusCreated, e.SignedIn,
		reqtest.JSON(claim.NextPayerRequest{PayerID: planFidelis}))
}

func (e *env) billNextRefused(claimID, payerID string, want int, opts ...reqtest.Option) string {
	e.T.Helper()
	return reqtest.Expect[struct {
		Message string `json:"message"`
	}](e.T, http.MethodPost, e.base()+"/"+claimID+"/next-payer", want,
		append([]reqtest.Option{e.SignedIn, reqtest.JSON(claim.NextPayerRequest{PayerID: payerID})}, opts...)...).Message
}

func (e *env) wantNext(v claim.View, dates ...string) {
	e.T.Helper()
	if len(v.NextPayers) != 1 || v.NextPayers[0].PayerID != planFidelis || v.NextPayers[0].PayerName != fidelisName ||
		v.NextPayers[0].WithdrawFirst || !slices.Equal(v.NextPayers[0].ServiceDates, dates) {
		e.T.Fatalf("next payers = %+v, want Fidelis Care for %v", v.NextPayers, dates)
	}
	for _, p := range v.Problems {
		if strings.Contains(strings.ToLower(p.Text), "delete") {
			e.T.Fatalf("problem = %q, on a Claim with another way out", p.Text)
		}
	}
}

func (e *env) notSent() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{zipProblem}}, nil)
	e.drain()
	return e.read(v.ClaimID)
}

func (e *env) sendGaveUp(v claim.View) claim.View {
	e.T.Helper()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	for range len(outbox.BackoffSchedule) {
		e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: msgSlow})
		e.drain()
		e.makeDue()
	}
	return e.read(v.ClaimID)
}

func (e *env) notAccepted() claim.View {
	e.T.Helper()
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, rejected("Subscriber not eligible"))
	return e.read(v.ClaimID)
}

func TestNextPayer_TheVisitGoesToThePayerThatCoversItNowAndWhatWasSentStays(t *testing.T) {
	cases := map[string]struct {
		claim func(*env) claim.View
		sent  int
	}{
		aNewDraft:                        {(*env).readyDraft, 0},
		"refused by the clearinghouse":   {(*env).notSent, 1},
		"a send that never got through":  {func(e *env) claim.View { return e.sendGaveUp(e.readyDraft()) }, 1},
		notTaken:                         {(*env).notAccepted, 1},
		"returned to fix":                {(*env).returnedToFix, 1},
		"denied":                         {(*env).denied, 1},
		"a correction of a denied Claim": {func(e *env) claim.View { return e.correct(e.denied().ClaimID) }, 1},
		"a correction the payer returned": {func(e *env) claim.View {
			sent := e.correctAndSend(e.denied())
			e.acknowledge(sent.PatientControlNumber, rejected("Subscriber not eligible"))
			return e.read(sent.ClaimID)
		}, 2},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := tc.claim(e)
			visitID := v.Lines[0].VisitID
			if v.NextPayers != nil {
				t.Fatalf("next payers = %+v before the Payer changed", v.NextPayers)
			}
			e.fidelisFrom(visitDay)

			before := e.read(v.ClaimID)
			e.wantNext(before, visitDay)
			if before.Status == claim.StatusDraft {
				e.wantCodes(before, claim.CodePayerChanged)
				if want := "Payer on Mar 10, 2027: Fidelis Care"; before.Problems[0].Text != want {
					t.Fatalf("problem = %q, want %q", before.Problems[0].Text, want)
				}
			}

			next := e.billNext(v.ClaimID)

			e.wantCodes(next)
			if next.ClaimID == v.ClaimID || next.Version != 1 || next.FrequencyCode != claim.FrequencyOriginal || next.Lines[0].PayerID != planFidelis ||
				next.Lines[0].VisitID != visitID || next.PatientControlNumber == v.PatientControlNumber || next.NextPayers != nil {
				t.Fatalf("next = %+v, want a new original to Fidelis Care", next)
			}
			if e.heldVisits(visitID) != 1 || e.activityCount("claim_payer_changed") != 1 {
				t.Fatal("the Visit is not on one Claim, or the move is not in Activity")
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, keptOnRecord, v.ClaimID); n != tc.sent {
				t.Fatalf("sent versions on record = %d, want %d", n, tc.sent)
			}
			if tc.sent == 0 {
				reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+v.ClaimID, http.StatusNotFound, e.SignedIn)
				return
			}
			old := e.read(v.ClaimID)
			if st := old.ClaimStatus; st.State != claim.StateClosed || st.Label != "Closed" || st.Reason == "" || st.Action != nil || st.Deadline != nil || st.CanVoid {
				t.Fatalf("the first Claim stands as %+v", st)
			}
			if l := old.Lines[0]; old.Status != claim.StatusFrozen || old.NextPayers != nil || l.PayerID != "medicaid-ny" || l.NowOnClaimID == nil || *l.NowOnClaimID != next.ClaimID {
				t.Fatalf("the first Claim reads %+v", old)
			}
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			if e.submissions("pending") != 0 {
				t.Fatal("a Claim with no Visits left went again")
			}
			e.act(v.ClaimID, "refile", http.StatusConflict)
			e.act(v.ClaimID, "correct", http.StatusConflict)
			e.billNextRefused(v.ClaimID, planFidelis, http.StatusConflict)

			e.coveredBy(fidelisName)
			e.send(next.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			if got := e.lastSubmission(); got.PatientControlNumber != next.PatientControlNumber || got.Resubmission != nil {
				t.Fatalf("submission = %+v", got)
			}
		})
	}
}

func TestNextPayer_IsNotOfferedWhileThePayerHasTheClaim(t *testing.T) {
	cases := map[string]func(*env) claim.View{
		"on its way": func(e *env) claim.View {
			v := e.readyDraft()
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			return v
		},
		"accepted": func(e *env) claim.View {
			v := e.sent()
			e.acknowledge(v.PatientControlNumber, accepted())
			return v
		},
		"paid nothing, with no word on why": func(e *env) claim.View {
			v := e.sentAndEnrolled()
			e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))
			return v
		},
		"a withdrawal": func(e *env) claim.View { _, w := e.withdrawn(); return w },
	}
	for name, make := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := make(e)
			e.fidelisFrom(visitDay)

			if got := e.read(v.ClaimID); got.NextPayers != nil {
				t.Fatalf("next payers = %+v", got.NextPayers)
			}
			if message := e.billNextRefused(v.ClaimID, planFidelis, http.StatusConflict); message != claim.MsgNotNextPayer {
				t.Fatalf("refusal = %q", message)
			}
		})
	}
}

func TestNextPayer_APaidClaimIsWithdrawnFirst(t *testing.T) {
	for name, open := range map[string]func(*env) claim.View{
		"paid in part":               (*env).partlyPaid,
		"a correction of a paid one": func(e *env) claim.View { return e.correct(e.partlyPaid().ClaimID) },
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := open(e)
			e.fidelisFrom(visitDay)

			got := e.read(v.ClaimID)
			if len(got.NextPayers) != 1 || !got.NextPayers[0].WithdrawFirst {
				t.Fatalf("next payers = %+v, want the withdrawal named first", got.NextPayers)
			}
			if message := e.billNextRefused(v.ClaimID, planFidelis, http.StatusConflict); message != claim.MsgWithdrawFirst {
				t.Fatalf("refusal = %q", message)
			}

			if got.Status == claim.StatusDraft {
				reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
			}
			e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()
			e.acknowledge(e.lastSubmission().PatientControlNumber, accepted())
			if next := e.draft(v.Lines[0].VisitID); next.Lines[0].PayerID != planFidelis {
				t.Fatalf("line = %+v", next.Lines[0])
			}
		})
	}
}

func TestNextPayer_OnlyTheVisitsItCoversLeaveTheClaim(t *testing.T) {
	cases := map[string]struct {
		claim   func(*env, claim.View) claim.View
		reopens bool
	}{
		aNewDraft:                       {func(_ *env, v claim.View) claim.View { return v }, false},
		"a send that never got through": {func(e *env, v claim.View) claim.View { return e.sendGaveUp(v) }, true},
		notTaken: {func(e *env, v claim.View) claim.View {
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			e.acknowledge(v.PatientControlNumber, rejected("Subscriber not eligible"))
			return e.read(v.ClaimID)
		}, true},
		"returned to fix": {func(e *env, v claim.View) claim.View {
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			e.acknowledge(v.PatientControlNumber, rejected("Subscriber not eligible"))
			e.act(v.ClaimID, "refile", http.StatusOK)
			return e.read(v.ClaimID)
		}, false},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			kept := e.visit(priorDay, 45)
			moves, movesToo := e.visit(visitDay, 45), e.visit(dayAfter, 45)
			v := tc.claim(e, e.draft(kept, moves, movesToo))
			e.fidelisFrom(visitDay)
			e.wantNext(e.read(v.ClaimID), visitDay, dayAfter)

			next := e.billNext(v.ClaimID)

			if len(next.Lines) != 2 || next.Lines[0].VisitID != moves || next.Lines[1].VisitID != movesToo {
				t.Fatalf("next = %+v", next.Lines)
			}
			old := e.read(v.ClaimID)
			if old.NextPayers != nil || old.ClaimStatus.State == claim.StateClosed || old.ClaimStatus.Action == nil {
				t.Fatalf("the first Claim reads %+v", old)
			}
			if tc.reopens {
				if !offers(old.ClaimStatus, claim.ActionRefile) || old.Submission.CanSendAgain || len(old.Lines) != 3 {
					t.Fatalf("the first Claim reads %+v", old)
				}
				e.act(v.ClaimID, "refile", http.StatusOK)
				old = e.read(v.ClaimID)
			}
			e.wantCodes(old)
			if len(old.Lines) != 1 || old.Lines[0].VisitID != kept {
				t.Fatalf("lines left = %+v", old.Lines)
			}
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			if got := e.lastSubmission(); len(got.Lines) != 1 || got.PatientControlNumber != v.PatientControlNumber {
				t.Fatalf("submission = %+v", got)
			}
		})
	}
}

func TestNextPayer_APaymentOnAClosedClaimStillShowsAndCanBeWithdrawn(t *testing.T) {
	e := newEnv(t)
	v := e.denied()
	e.fidelisFrom(visitDay)
	e.billNext(v.ClaimID)

	e.remit("TRN-LATE", paying(v.PatientControlNumber, 5000))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaidInPart || !st.CanVoid || st.Action != nil {
		t.Fatalf("status = %+v", st)
	}
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	if got := e.lastSubmission(); got.Resubmission == nil || !got.Resubmission.Void || len(got.Lines) != 1 {
		t.Fatalf("submission = %+v, want the withdrawal with the line it was paid on", got)
	}
}

func TestNextPayer_ARefusedMoveChangesNothing(t *testing.T) {
	e := newEnv(t)
	v := e.notAccepted()
	visitID := v.Lines[0].VisitID
	e.fidelisFrom(visitDay)
	e.Exec(`UPDATE visits SET place = NULL WHERE id = $1`, visitID)

	e.billNextRefused(v.ClaimID, planFidelis, http.StatusConflict)

	if e.heldVisits(visitID) != 1 || e.count("claims") != 1 || e.activityCount("claim_payer_changed") != 0 {
		t.Fatal("a refused move took the Visit off its Claim")
	}
	e.billNextRefused(v.ClaimID, "medicaid-ny", http.StatusConflict)
	e.billNextRefused(noSuchID, planFidelis, http.StatusNotFound)
	e.billNextRefused(v.ClaimID, planFidelis, http.StatusForbidden, e.As(e.Colleague()))
	newEnvAs(t, []fixture.StaffOption{fixture.NoRole()}).billNextRefused(noSuchID, planFidelis, http.StatusForbidden)
}

func TestNextPayer_AVisitMovedToADayAnotherPayerCoversGoesToThatPayer(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.fidelisFrom(dayAfter)
	e.Exec(`UPDATE visits SET started_at = '2027-03-11T15:00:00Z' WHERE id = $1`, v.Lines[0].VisitID)

	e.wantNext(e.read(v.ClaimID), dayAfter)
	e.wantCodes(e.read(v.ClaimID), claim.CodePayerChanged)
	e.refill(v, 0, http.StatusConflict)

	if next := e.billNext(v.ClaimID); next.Lines[0].ServiceDate != dayAfter {
		t.Fatalf("line = %+v", next.Lines[0])
	}
}

func TestNextPayer_AVisitMovedToADayItsOwnPayerCoversIsOnlyUpdated(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.fidelisFrom(visitDay)
	e.Exec(`UPDATE visits SET started_at = '2027-03-09T15:00:00Z' WHERE id = $1`, v.Lines[0].VisitID)

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodeVisitChanged)
	if got.NextPayers != nil {
		t.Fatalf("next payers = %+v", got.NextPayers)
	}
}

func TestNextPayer_APayerDoulaCloudCannotSendToIsNamedAsThat(t *testing.T) {
	e := newEnv(t)
	v := e.returnedToFix()
	e.Exec(`UPDATE payer_periods SET kind = 'tricare', jurisdiction = NULL WHERE engagement_id = $1`, e.Engagement.ID)

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodePayerChanged)
	if want := "DoulaCloud cannot send Claims to the Payer for Mar 10, 2027 yet"; got.Problems[0].Text != want || got.NextPayers != nil {
		t.Fatalf("problem = %q, next payers = %+v", got.Problems[0].Text, got.NextPayers)
	}
}

func TestVoid_APaidClaimWhoseCorrectionCameBackCanBeWithdrawn(t *testing.T) {
	for name, returned := range map[string]func(*env, claim.View){
		"refused by the clearinghouse": func(e *env, paid claim.View) {
			e.correct(paid.ClaimID)
			e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
			clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{zipProblem}}, nil)
			e.drain()
		},
		notTaken: func(e *env, paid claim.View) {
			e.acknowledge(e.correctAndSend(paid).PatientControlNumber, rejected("Invalid"))
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			paid := e.partlyPaid()
			returned(e, paid)
			if !e.read(paid.ClaimID).ClaimStatus.CanVoid {
				t.Fatal("the payment stands, and the Claim offers no withdrawal")
			}

			e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()

			if got := e.lastSubmission(); got.Resubmission == nil || !got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber {
				t.Fatalf("resubmission = %+v", got.Resubmission)
			}
		})
	}
}
