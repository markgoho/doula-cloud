package claim_test

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func (e *env) anHourPasses() {
	e.T.Helper()
	e.moveTo(e.now.Add(time.Hour))
}

func (e *env) clearinghouseAnswers(pcn string, status clearinghouse.StatusMessage) {
	e.T.Helper()
	id := fmt.Sprintf("277-%d", deliveries.Add(1))
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveClaimAcknowledgment, []clearinghouse.ClaimAcknowledgment{{
		PatientControlNumber: pcn, FromClearinghouse: true, Statuses: []clearinghouse.StatusMessage{status}}}, nil)
	if code := e.deliver(id, "transaction.x12.277", id); code != http.StatusOK {
		e.T.Fatalf("acknowledgment delivery = %d", code)
	}
}

// tookBack is a paid Claim whose withdrawal the payer accepted and then
// refused, with what a person did in between.
func (e *env) tookBack(between func(visitID string)) claim.View {
	e.T.Helper()
	v, w := e.withdrawn()
	e.acknowledge(w.PatientControlNumber, accepted())
	between(v.Lines[0].VisitID)
	e.anHourPasses()
	e.acknowledge(w.PatientControlNumber, rejected(wordsNotOnFile))
	return e.read(v.ClaimID)
}

func (e *env) lastFileEntry() string {
	e.T.Helper()
	return e.lastEntry("claim_file_received")
}

func (e *env) lastEntry(action string) string {
	e.T.Helper()
	tx := e.DB.BeginAdmin(e.T)
	defer func() { _ = tx.Rollback() }()
	var sealed []byte
	if err := tx.QueryRowContext(e.T.Context(),
		`SELECT diff FROM activity WHERE action = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, action).Scan(&sealed); err != nil {
		e.T.Fatal(err)
	}
	opened, err := clientkey.OpenUnrecorded(e.T.Context(), tx, testdb.Scalar[string](e.T, e.DB.Admin, `SELECT client_id FROM engagements WHERE id = $1`, e.Engagement.ID), sealed)
	if err != nil {
		e.T.Fatal(err)
	}
	return string(opened)
}

func TestVoid_TheClearinghousePassingItOnIsNotThePayersAnswer(t *testing.T) {
	passedOn := func(e *env, pcn string) { e.clearinghouseAnswers(pcn, accepted()) }
	took := func(e *env, pcn string) { e.acknowledge(pcn, accepted()) }
	refused := func(e *env, pcn string) { e.acknowledge(pcn, rejected(wordsNotOnFile)) }
	stopped := func(e *env, pcn string) { e.clearinghouseAnswers(pcn, rejected(wordsNotOnFile)) }
	for name, tc := range map[string]struct {
		answers []func(*env, string)
		state   claim.State
		held    int
	}{
		"passed on, no answer yet":       {[]func(*env, string){passedOn}, claim.StateWithPayer, 1},
		"passed on, then refused":        {[]func(*env, string){passedOn, refused}, claim.StatePaidInPart, 1},
		"refused, then passed on":        {[]func(*env, string){refused, passedOn}, claim.StatePaidInPart, 1},
		"passed on, then accepted":       {[]func(*env, string){passedOn, took}, claim.StateVoided, 0},
		"accepted, then passed on":       {[]func(*env, string){took, passedOn}, claim.StateVoided, 0},
		"refused, then accepted":         {[]func(*env, string){refused, took}, claim.StateVoided, 0},
		"stopped at the clearinghouse":   {[]func(*env, string){stopped}, claim.StatePaidInPart, 1},
		"accepted, refused and accepted": {[]func(*env, string){took, refused, took}, claim.StateVoided, 0},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v, w := e.withdrawn()
			for _, answer := range tc.answers {
				answer(e, w.PatientControlNumber)
				e.anHourPasses()
			}

			if got := e.read(v.ClaimID).ClaimStatus.State; got != tc.state {
				t.Errorf("state = %q, want %q", got, tc.state)
			}
			if held := e.heldVisits(v.Lines[0].VisitID); held != tc.held {
				t.Errorf("held = %d, want %d", held, tc.held)
			}
		})
	}
}

func TestAcknowledgment_FromAClearinghouseLeavesAClaimWithThePayer(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.clearinghouseAnswers(v.PatientControlNumber, accepted())
	passedOn := e.read(v.ClaimID).ClaimStatus
	e.anHourPasses()
	e.acknowledge(v.PatientControlNumber, accepted())

	if took := e.read(v.ClaimID).ClaimStatus; !reflect.DeepEqual(passedOn, v.ClaimStatus) || !reflect.DeepEqual(took, v.ClaimStatus) {
		t.Fatalf("sent %+v, passed on %+v, accepted %+v: want all three alike", v.ClaimStatus, passedOn, took)
	}

	e.anHourPasses()
	e.acknowledge(v.PatientControlNumber, rejected(wordsNotOnFile))
	e.anHourPasses()
	e.clearinghouseAnswers(v.PatientControlNumber, accepted())
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotAccepted {
		t.Fatalf("status = %+v, want the payer's rejection to stand", st)
	}
}

func TestVoid_TheDayOfARefusalIsNotTheDayTheClearinghousePassedItOn(t *testing.T) {
	e := newEnv(t)
	v, w := e.withdrawn()
	e.acknowledge(w.PatientControlNumber, rejected(wordsNotOnFile))
	e.moveTo(e.now.AddDate(0, 0, 2))
	e.clearinghouseAnswers(w.PatientControlNumber, accepted())

	e.wantRefusals(e.read(v.ClaimID), 1)
}

func TestVoid_RefusedAfterItWasAcceptedPutsTheVisitsBack(t *testing.T) {
	for name, refuse := range map[string]func(*env, claim.View){
		"by an acknowledgment": func(e *env, w claim.View) { e.acknowledge(w.PatientControlNumber, rejected(wordsNotOnFile)) },
		"by a remittance": func(e *env, w claim.View) {
			e.remit("TRN-VOID-DENIED", remitted("4", w.PatientControlNumber, "TCN-VOID", 0, ""))
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v, w := e.withdrawn()
			e.acknowledge(w.PatientControlNumber, accepted())
			e.anHourPasses()

			refuse(e, w)

			after := e.read(v.ClaimID)
			if after.VersionID != v.VersionID || after.ClaimStatus.State != claim.StatePaidInPart {
				t.Fatalf("status = %+v", after.ClaimStatus)
			}
			if e.heldVisits(v.Lines[0].VisitID) != 1 {
				t.Fatal("the Claim is still paid and its Visit is free for another Claim")
			}
			if entry := e.lastFileEntry(); !strings.Contains(entry, `"visitsHeldAgain":["`+v.Lines[0].VisitID+`"]`) {
				t.Fatalf("entry = %s", entry)
			}
			if says := after.RefusedWithdrawals[0].PayerSays; says == "" || says == accepted().Message {
				t.Fatalf("the refusal reads %q", says)
			}
		})
	}
}

func TestVoid_AVisitOnAnotherDraftByThenCannotBeSentAndComesBackWhenTheDraftGoes(t *testing.T) {
	e := newEnv(t)
	var draft claim.View
	first := e.tookBack(func(visitID string) { draft = e.draft(visitID) })
	visitID := first.Lines[0].VisitID

	if l := first.Lines[0]; l.NowOnClaimID == nil || *l.NowOnClaimID != draft.ClaimID || l.IsRemoved || l.IsOnSuperbill || l.PaidOnClaimID != nil {
		t.Fatalf("the first Claim's line = %+v", l)
	}
	if !first.ClaimStatus.CanVoid || first.ClaimStatus.State != claim.StatePaidInPart {
		t.Fatalf("the first Claim stands as %+v", first.ClaimStatus)
	}
	draft = e.read(draft.ClaimID)
	if entry := e.lastFileEntry(); !strings.Contains(entry, `"visitsOnAnotherRecord":["`+visitID+`"]`) || strings.Contains(entry, "visitsHeldAgain") {
		t.Fatalf("entry = %s", entry)
	}
	e.wantCodes(draft, claim.CodeVisitStillPaid)
	if l := draft.Lines[0]; l.PaidOnClaimID == nil || *l.PaidOnClaimID != first.ClaimID {
		t.Fatalf("the draft's line = %+v", l)
	}
	e.send(draft.ClaimID, http.StatusConflict, claim.SendRequest{})

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+draft.ClaimID, http.StatusNoContent, e.SignedIn)

	if after := e.read(first.ClaimID); e.heldVisits(visitID) != 1 || after.Lines[0].NowOnClaimID != nil || !offers(after.ClaimStatus, claim.ActionCorrect) {
		t.Fatalf("after the draft went = %+v", after)
	}
	e.draftRefused(http.StatusConflict, visitID)
}

func TestVoid_ASecondWithdrawalThePayerAcceptsClearsTheOtherDraft(t *testing.T) {
	e := newEnv(t)
	var draft claim.View
	first := e.tookBack(func(visitID string) { draft = e.draft(visitID) })

	e.void(first.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	e.acknowledge(e.read(first.ClaimID).PatientControlNumber, accepted())

	e.wantCodes(e.read(draft.ClaimID))
	if e.read(first.ClaimID).ClaimStatus.State != claim.StateVoided || e.heldVisits(first.Lines[0].VisitID) != 1 {
		t.Fatal("the draft lost the Visit, or the first Claim does not read as Withdrawn")
	}
}

func TestVoid_AClaimWaitingToGoWhenThePayerRefusesIsNotFiled(t *testing.T) {
	e := newEnv(t)
	var second claim.View
	e.tookBack(func(visitID string) {
		second = e.draft(visitID)
		e.send(second.ClaimID, http.StatusOK, claim.SendRequest{})
	})
	filed := len(e.fake.Calls(clearinghouse.MethodSubmitClaim))

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != filed || e.submissions("dead_lettered") != 1 {
		t.Fatal("care the payer still holds as paid was filed a second time")
	}
	e.send(second.ClaimID, http.StatusConflict, claim.SendRequest{})
	if l := e.read(second.ClaimID).Lines[0]; l.PaidOnClaimID == nil {
		t.Fatalf("line = %+v", l)
	}
}

func TestVoid_AVisitOnASuperbillByThenIsNamedAndTheSuperbillCannotBeIssued(t *testing.T) {
	e := newEnvWithSuperbills(t)
	first := e.tookBack(func(string) {
		if dates := e.superbillDates(); !slices.Equal(dates, []string{visitDay}) {
			t.Fatalf("superbill lines = %v", dates)
		}
	})
	if l := first.Lines[0]; !l.IsOnSuperbill || l.IsRemoved || l.NowOnClaimID != nil {
		t.Fatalf("line = %+v", l)
	}
	bill := e.PracticeURL("/engagements/" + e.Engagement.ID + "/superbills/" + testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM superbills`))
	refused := reqtest.Expect[struct {
		Message string `json:"message"`
	}](t, http.MethodPost, bill+"/issue", http.StatusConflict, e.SignedIn, reqtest.Header("Idempotency-Key", "issue-1"))
	if refused.Message != superbill.MsgVisitStillPaid {
		t.Fatalf("refusal = %q", refused.Message)
	}

	reqtest.ExpectStatus(t, http.MethodDelete, bill, http.StatusNoContent, e.SignedIn)

	if l := e.read(first.ClaimID).Lines[0]; l.IsOnSuperbill || l.IsRemoved || e.heldVisits(l.VisitID) != 1 {
		t.Fatalf("after the Superbill went = %+v", l)
	}
}

func TestVoid_AVisitThatHadLeftForAnotherPayerDoesNotComeBack(t *testing.T) {
	e := newEnv(t)
	v := e.denied()
	e.fidelisFrom(visitDay)
	next := e.billNext(v.ClaimID)
	e.remit("TRN-LATE", paying(v.PatientControlNumber, 5000))
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	pcn := e.read(v.ClaimID).PatientControlNumber
	e.acknowledge(pcn, accepted())
	e.anHourPasses()
	e.acknowledge(pcn, rejected(wordsNotOnFile))

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+next.ClaimID, http.StatusNoContent, e.SignedIn)

	if e.heldVisits(v.Lines[0].VisitID) != 0 {
		t.Fatal("the withdrawal's refusal took back a Visit the withdrawal never freed")
	}
}

// A denial can come as "processed", 1, 2 or 3, and not only as 4 (#4616).
func TestVoid_DeniedAsProcessedLeavesTheClaimPaid(t *testing.T) {
	for _, status := range []string{"1", "2", "3"} {
		for _, acknowledged := range []bool{false, true} {
			t.Run(fmt.Sprintf("claim status %s, acknowledged first %t", status, acknowledged), func(t *testing.T) {
				e := newEnv(t)
				v, w := e.withdrawn()
				if acknowledged {
					e.acknowledge(w.PatientControlNumber, accepted())
					e.anHourPasses()
				}

				e.remit("TRN-VOID-DENIED", remitted(status, w.PatientControlNumber, "TCN-VOID", 0, deniedCode))

				after := e.read(v.ClaimID)
				if after.VersionID != v.VersionID || after.ClaimStatus.State != claim.StatePaidInPart || !after.ClaimStatus.CanVoid {
					t.Errorf("status = %+v, want the Claim still paid", after.ClaimStatus)
				}
				if e.heldVisits(v.Lines[0].VisitID) != 1 {
					t.Error("the Claim is still paid and its Visit is free for another Claim")
				}
				if len(after.RefusedWithdrawals) != 1 || after.RefusedWithdrawals[0].PayerSays == "" {
					t.Errorf("withdrawals not accepted = %+v", after.RefusedWithdrawals)
				}
				if entry := e.lastFileEntry(); strings.Contains(entry, "freed") || strings.Contains(entry, "visitsHeldAgain") != acknowledged {
					t.Errorf("entry = %s", entry)
				}
			})
		}
	}
}

func TestVoid_ARemittanceThatDoesNotSayLeavesTheWithdrawalUnsettled(t *testing.T) {
	const label = "Withdrawal not settled"
	silent := func(e *env, pcn string) {
		e.remit("TRN-VOID-SILENT", remitted("2", pcn, "TCN-VOID", 0, ""))
		e.anHourPasses()
	}
	took := func(e *env, pcn string) {
		e.acknowledge(pcn, accepted())
		e.anHourPasses()
	}
	for name, answers := range map[string][]func(*env, string){
		"alone":                      {silent},
		"after it was acknowledged":  {took, silent},
		"before it was acknowledged": {silent, took},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.enrollForStatus()
			v, w := e.withdrawn()
			for _, answer := range answers {
				answer(e, w.PatientControlNumber)
			}

			st := e.read(v.ClaimID).ClaimStatus
			if st.Label != label || st.State != claim.StateWithPayer || !offers(st, claim.ActionCheckStatus) || !st.CanVoid {
				t.Fatalf("status = %+v", st)
			}
			if e.heldVisits(v.Lines[0].VisitID) != 1 {
				t.Fatal("the Visit is free and the payer has not said the Claim is withdrawn")
			}
		})
	}

	t.Run("a status answer that denies it leaves the Claim paid", func(t *testing.T) {
		e := newEnv(t)
		e.enrollForStatus()
		v, w := e.withdrawn()
		silent(e, w.PatientControlNumber)

		e.payerSays(w, "F1")
		if st := e.read(v.ClaimID).ClaimStatus; st.Label != label || !strings.Contains(st.Reason, "Finalized: Answered.") {
			t.Fatalf("after an answer that settles nothing = %+v", st)
		}
		e.anHourPasses()
		e.payerSays(w, "F2")

		after := e.read(v.ClaimID)
		if after.VersionID != v.VersionID || after.ClaimStatus.State != claim.StatePaidInPart ||
			len(after.RefusedWithdrawals) != 1 || after.RefusedWithdrawals[0].PayerSays != "Finalized: Answered." {
			t.Fatalf("after = %+v", after)
		}
	})

	t.Run("it can be withdrawn again, and the payer can then take it", func(t *testing.T) {
		e := newEnv(t)
		v, w := e.withdrawn()
		silent(e, w.PatientControlNumber)

		e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
		e.drain()
		again := e.read(v.ClaimID)
		if sent := e.lastSubmission(); again.VersionID == w.VersionID || sent.Resubmission == nil || !sent.Resubmission.Void || sent.Resubmission.PayerClaimNumber != payerNumber {
			t.Fatalf("sent again = %+v, submission = %+v", again.ClaimStatus, sent)
		}
		e.remit("TRN-REV", remitted("22", v.PatientControlNumber, payerNumber, -5000, ""))
		if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateVoided || e.heldVisits(v.Lines[0].VisitID) != 0 {
			t.Fatalf("status = %+v", st)
		}
	})

	t.Run("a payer that takes no status checks is asked another way", func(t *testing.T) {
		e := newEnv(t)
		v := e.sentToPlan(planHIP, "HIP / EmblemHealth")
		e.remit("TRN-1", remitted("1", v.PatientControlNumber, payerNumber, 5000, "97"))
		e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
		e.drain()
		w := e.read(v.ClaimID)
		silent(e, w.PatientControlNumber)
		if st := e.read(v.ClaimID).ClaimStatus; st.Action != nil || !strings.Contains(st.Reason, "It takes no status checks from DoulaCloud.") || !st.CanVoid {
			t.Fatalf("status = %+v", st)
		}
	})
}
