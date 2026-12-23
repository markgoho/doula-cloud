package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	waitingLabel = "Answered by the payer"
	waitingAsk   = "Record the day you mailed this Claim to see the answer."
	answeredDay  = "2027-06-08"
)

func (e *env) refusal(method, url string, opts ...reqtest.Option) string {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, method, url, http.StatusConflict, append([]reqtest.Option{e.SignedIn}, opts...)...).Message
}

func TestWaiting_ARemittanceBeforeTheMailingIsRecordedIsKeptAndAppliedOnce(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.lateDraft()

	e.remitOn(answeredDay, "TRN-W1", paying(v.PatientControlNumber, 5000), paying("NOSUCHCLAIM00001", 100))

	waiting := e.read(v.ClaimID)
	if st := waiting.ClaimStatus; st.State != claim.StateNotSent || st.PaidCents != nil || !st.AnswerWaits || st.Label != waitingLabel || st.Reason != waitingAsk || st.Action != nil ||
		slices.ContainsFunc(waiting.Late.Reasons, func(r claim.LateReason) bool { return !r.OnPaper }) {
		t.Fatalf("status = %+v", st)
	}
	e.wantMoney(0, 0, 0)
	if e.count("claim_files") != 1 || e.activityCount("claim_file_received") != 1 ||
		testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_kind::text FROM activity WHERE action = 'claim_file_received'`) != "system" {
		t.Fatal("the answer is not kept with one entry for its arrival")
	}
	fileID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM claim_files`)
	if entry := e.lastFileEntry(); !strings.Contains(entry, `"waitsForMailing":true`) {
		t.Fatalf("arrival entry = %s", entry)
	}
	arrived := testdb.Scalar[time.Time](t, e.DB.Admin, `SELECT received_at FROM claim_files`)

	e.moveTo(day91.Add(48 * time.Hour))
	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaidInPart || *st.PaidCents != 5000 || st.AnswerWaits {
		t.Fatalf("status = %+v", st)
	}
	e.wantMoney(5000, 0, 1)
	if at := testdb.Scalar[time.Time](t, e.DB.Admin, `SELECT received_at FROM claim_payments`); !at.Equal(arrived) {
		t.Fatalf("received at %v, want when it came, %v", at, arrived)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT paid_on::text FROM claims WHERE id = $1`, v.ClaimID) != answeredDay || e.count("claim_payment_lines") != 1 {
		t.Fatal("the payment was not applied whole")
	}
	if entry := e.lastEntry("claim_mailed"); !strings.Contains(entry, `"answerFileIds":["`+fileID+`"]`) {
		t.Fatalf("mailing entry = %s, want the answer it let through", entry)
	}

	e.remitOn(answeredDay, "TRN-W1", paying(v.PatientControlNumber, 5000))
	e.wantMoney(5000, 0, 1)
}

func TestWaiting_AnAnswerWithNoDateCountsFromTheDayItCame(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.remitOn("", "TRN-W2", paying(v.PatientControlNumber, 8437))
	came := testdb.Scalar[string](t, e.DB.Admin, `SELECT (received_at AT TIME ZONE 'America/New_York')::date::text FROM claim_files`)

	e.moveTo(day91.Add(72 * time.Hour))
	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT paid_on::text FROM claims WHERE id = $1`, v.ClaimID); got != came {
		t.Fatalf("paid on %s, want %s", got, came)
	}
}

func TestWaiting_AnAcknowledgmentBeforeTheMailingIsRecordedIsKept(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()

	e.acknowledge(v.PatientControlNumber, rejected("Invalid diagnosis code"))
	if st := e.read(v.ClaimID).ClaimStatus; e.count("claim_acknowledgments") != 0 || !st.AnswerWaits {
		t.Fatalf("status = %+v", st)
	}
	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotAccepted || !strings.Contains(st.Reason, "Invalid diagnosis code") {
		t.Fatalf("status = %+v", st)
	}
}

func TestWaiting_AReversalAndItsPaymentAreAppliedInOrder(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.lateDraft()
	e.remitOn(answeredDay, "TRN-W3", paying(v.PatientControlNumber, 5000))
	e.anHourPasses()
	e.remitOn(answeredDay, "TRN-W4", remitted("1", v.PatientControlNumber, "ICN-2", 8437, ""), remitted("22", v.PatientControlNumber, "ICN-1", -5000, ""))

	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid || *st.PaidCents != 8437 {
		t.Fatalf("status = %+v", st)
	}
	e.wantMoney(8437, 0, 2)
}

func TestWaiting_AnAnsweredClaimIsNotSentAgainOrDeleted(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.remitOn(answeredDay, "TRN-W5", paying(v.PatientControlNumber, 5000))
	url := e.base() + "/" + v.ClaimID

	if got := e.refusal(http.MethodPost, url+"/send", reqtest.JSON(eligibilityDelay()), reqtest.Header("Idempotency-Key", "waiting-send")); got != claim.MsgRecordMailingFirst {
		t.Errorf("send: %q", got)
	}
	for name, step := range map[string]struct {
		method, path string
		opts         []reqtest.Option
	}{
		"delete":        {http.MethodDelete, "", nil},
		"another Payer": {http.MethodPost, "/next-payer", []reqtest.Option{reqtest.JSON(claim.NextPayerRequest{PayerID: "tricare"})}},
		"remove Visits": {http.MethodPost, "/remove-visits", nil},
	} {
		if got := e.refusal(step.method, url+step.path, step.opts...); got != claim.MsgAnswerWaiting {
			t.Errorf("%s: %q", name, got)
		}
	}
	if e.versions(v.ClaimID) != 1 || e.submissions("pending") != 0 {
		t.Fatal("a refused act changed the Claim")
	}
}

func TestWaiting_AnAnswerToASendThatGaveUpIsAppliedOnceItGoes(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: 400, Message: msgDown})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-W6", paying(v.PatientControlNumber, 8437))
	if st := e.read(v.ClaimID).ClaimStatus; st.PaidCents != nil || !st.AnswerWaits || !strings.HasPrefix(st.Reason, "There is no record of this Claim going to the payer. The Claim did not reach") {
		t.Fatalf("status = %+v", st)
	}

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid {
		t.Fatalf("status = %+v", st)
	}
	if entry := e.lastFileEntry(); e.activityCount("claim_file_received") != 2 || !strings.Contains(entry, `"answerFileIds":["`) {
		t.Fatalf("last entry = %s, want the answer applied", entry)
	}
}

func TestWaiting_AnAcceptedWithdrawalFreesTheVisitsOnceItsSendGoes(t *testing.T) {
	e := newEnv(t)
	v := e.partlyPaid()
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: 400, Message: msgDown})
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	w := e.read(v.ClaimID)
	e.acknowledge(w.PatientControlNumber, accepted())
	if held := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_visits WHERE live`); held == 0 || !e.read(v.ClaimID).ClaimStatus.AnswerWaits {
		t.Fatalf("%d Visits held, want them held until the withdrawal is known to have gone", held)
	}

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if held := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_visits WHERE live`); held != 0 {
		t.Fatalf("%d Visits still held after the withdrawal", held)
	}
}
