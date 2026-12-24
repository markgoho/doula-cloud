package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

const sendArrived = "claim_send_arrived"

func (e *env) refuseSends() {
	e.T.Helper()
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: 400, Message: msgDown})
}

func (e *env) wantArrived(claimID string, sends int) {
	e.T.Helper()
	v := e.read(claimID)
	if st := v.ClaimStatus; st.State != claim.StatePaid || st.AnswerWaits || v.Submission.Status != claim.SubmissionSent || v.Submission.CanSendAgain {
		e.T.Fatalf("status = %+v, submission = %+v, want the answer applied to the send", st, v.Submission)
	}
	if got := len(e.fake.Calls(clearinghouse.MethodSubmitClaim)); got != sends {
		e.T.Fatalf("%d sends, want %d", got, sends)
	}
	file := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id::text FROM claim_files ORDER BY received_at DESC LIMIT 1`)
	if entry := e.lastEntry(sendArrived); e.activityCount(sendArrived) != 1 || !strings.Contains(entry, `"answerFileIds":["`+file) || !strings.Contains(entry, v.VersionID) {
		e.T.Fatalf("entry = %s, want the version and the file %s", entry, file)
	}
	if e.activityCount("claim_send_failed") == 0 || e.submissions("dead_lettered") == 0 {
		e.T.Fatal("the failed send lost its history")
	}
}

func TestFailedSend_AnAnswerShowsWithoutASecondSend(t *testing.T) {
	t.Run("out of tries", func(t *testing.T) {
		e := newEnv(t)
		v := e.sendGaveUp(e.readyDraft())
		sends := len(e.fake.Calls(clearinghouse.MethodSubmitClaim))
		e.remit("TRN-F1", paying(v.PatientControlNumber, 8437))

		e.wantArrived(v.ClaimID, sends)
		e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
		e.drain()
		e.wantArrived(v.ClaimID, sends)
	})
	t.Run("paid in part", func(t *testing.T) {
		e := newEnv(t)
		v := e.sendGaveUp(e.readyDraft())
		e.remit("TRN-F8", paying(v.PatientControlNumber, 5000))

		if next := e.correct(v.ClaimID); next.FrequencyCode != "7" || next.Version != 2 {
			t.Fatalf("correction = %+v, want one that replaces the Claim", next)
		}
	})
	t.Run("refused outright", func(t *testing.T) {
		e := newEnv(t)
		v := e.readyDraft()
		e.refuseSends()
		e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
		e.drain()
		e.remit("TRN-F2", paying(v.PatientControlNumber, 8437))

		e.wantArrived(v.ClaimID, 1)
	})
	t.Run("answered before its last try", func(t *testing.T) {
		e := newEnv(t)
		v := e.onLastAttempt()
		e.remit("TRN-F3", paying(v.PatientControlNumber, 8437))
		if e.activityCount(sendArrived) != 0 {
			t.Fatal("a send still queued was called failed")
		}
		e.refuseSends()
		e.drain()

		e.wantArrived(v.ClaimID, 1)
	})
}

func TestFailedSend_ASecondSendStillQueuedIsSkipped(t *testing.T) {
	e := newEnv(t)
	v := e.sendGaveUp(e.readyDraft())
	sends := len(e.fake.Calls(clearinghouse.MethodSubmitClaim))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.remit("TRN-F4", paying(v.PatientControlNumber, 8437))
	e.drain()

	if e.submissions("skipped") != 1 || e.submissions("pending") != 0 {
		t.Fatal("the second send was not skipped")
	}
	e.wantArrived(v.ClaimID, sends)
}

func TestFailedSend_AnAnswerWaitsWhileASecondSendIsGoing(t *testing.T) {
	e := newEnv(t)
	v := e.sendGaveUp(e.readyDraft())
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	going, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = going.Rollback() }()
	if _, err := going.ExecContext(t.Context(), `SELECT 1 FROM claim_submissions WHERE status = 'pending' FOR UPDATE`); err != nil {
		t.Fatal(err)
	}
	e.remit("TRN-F5", paying(v.PatientControlNumber, 8437))
	if err := going.Rollback(); err != nil {
		t.Fatal(err)
	}
	if e.submissions("pending") != 1 || e.activityCount(sendArrived) != 0 {
		t.Fatal("a send that was going was taken for failed")
	}

	e.drain()

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid {
		t.Fatalf("status = %+v", st)
	}
}

func TestFailedSend_AnAnswerToOneThatNeverLeftDoulaCloudStillWaits(t *testing.T) {
	e := newEnv(t)
	v := e.waitedPastDay90()
	e.remit("TRN-F6", paying(v.PatientControlNumber, 8437))

	if st := e.read(v.ClaimID).ClaimStatus; !st.AnswerWaits || st.PaidCents != nil || e.activityCount(sendArrived) != 0 || e.count("claim_payments") != 0 {
		t.Fatalf("status = %+v, want the answer kept and not applied", st)
	}
}

func TestFailedSend_AnAcceptedWithdrawalFreesTheVisits(t *testing.T) {
	e := newEnv(t)
	v := e.partlyPaid()
	e.refuseSends()
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	e.acknowledge(e.read(v.ClaimID).PatientControlNumber, accepted())

	if held := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_visits WHERE live`); held != 0 || e.activityCount(sendArrived) != 1 {
		t.Fatalf("%d Visits still held after the withdrawal", held)
	}
}

func TestFailedSend_AnErasureHoldsTheClaimOnceItIsAnswered(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sendGaveUp(e.readyDraft())
	e.remit("TRN-F7", paying(v.PatientControlNumber, 8437))

	if held := e.eraseClient().Held; held == nil || held.Until == nil {
		t.Fatalf("held = %+v, want an end", held)
	}
	if ids := e.hold().MemberIDs; !slices.Equal(ids, []string{heldMember}) {
		t.Fatalf("member IDs = %v", ids)
	}
}
