package payerenrollment_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/reqtest"
)

const (
	startPath = "payer-enrollments"
	sendPath  = "payer-enrollments/send"
)

func (e *env) answers(path string, status int) string {
	e.T.Helper()
	return string(reqtest.ExpectBody(e.T, http.MethodPost, e.url(path), status, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer})))
}

func (e *env) refuseWrites(on, when string) (allow func()) {
	e.T.Helper()
	e.Exec(`CREATE OR REPLACE FUNCTION refuse_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'disk full'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_write BEFORE ` + on + ` FOR EACH ROW ` + when + ` EXECUTE FUNCTION refuse_write()`)
	return func() { e.Exec(`DROP TRIGGER refuse_write ON ` + on[strings.LastIndex(on, " ")+1:]) }
}

func (e *env) submissions() map[string]int {
	out := map[string]int{}
	for _, c := range e.fake.Calls(clearinghouse.MethodSubmitEnrollment) {
		out[c.Arg.(clearinghouse.EnrollmentSubmission).Request.Transactions[0]]++
	}
	return out
}

func (e *env) sentOnceEach() {
	e.T.Helper()
	sent := e.submissions()
	for _, kind := range payerenrollment.TransactionTypes {
		if sent[kind] != 1 {
			e.T.Errorf("%s was sent to the clearinghouse %d times, want once", kind, sent[kind])
		}
	}
}

func TestStart_ARetryAfterTheEnrollmentFailedReusesTheRegisteredProvider(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.fake.Fail(clearinghouse.MethodCreateEnrollment, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: errDown})
	if body := e.answers(startPath, http.StatusBadGateway); !strings.Contains(body, "could not reach the clearinghouse") {
		t.Fatalf("body = %s", body)
	}

	e.start()

	if got := len(e.fake.Calls(clearinghouse.MethodRegisterProvider)); got != 1 {
		t.Fatalf("RegisterProvider calls = %d, want 1: the retry registers no second provider", got)
	}
	e.sentOnceEach()
}

func TestStart_ARetryAfterEverythingWasUndoneReusesTheProviderAndSendsEachTypeOnce(t *testing.T) {
	e := newEnv(t)
	e.ready()
	allow := e.refuseWrites("INSERT ON payer_enrollments", "WHEN (NEW.transaction_type = 'claims')")
	e.answers(startPath, http.StatusInternalServerError)
	if got := e.count(`SELECT (SELECT count(*) FROM payer_enrollments) + (SELECT count(*) FROM clearinghouse_providers)`); got != 0 {
		t.Fatalf("rows after the failed write = %d, want none: the whole request is undone", got)
	}
	allow()

	e.start()

	if got := len(e.fake.Calls(clearinghouse.MethodRegisterProvider)); got != 1 {
		t.Fatalf("RegisterProvider calls = %d, want 1", got)
	}
	if got := len(e.fake.Calls(clearinghouse.MethodCreateEnrollment)); got != 7 {
		t.Fatalf("CreateEnrollment calls = %d, want the 3 lost drafts and 4 more", got)
	}
	e.sentOnceEach()
	for _, c := range e.fake.Calls(clearinghouse.MethodSubmitEnrollment) {
		id := c.Arg.(clearinghouse.EnrollmentSubmission).EnrollmentID
		if got := e.count(`SELECT count(*) FROM payer_enrollments WHERE enrollment_id = $1`, id); got != 1 {
			t.Errorf("%s was sent and no row holds it", id)
		}
	}
}

func TestStart_NoIdIsSentBeforeItIsCommitted(t *testing.T) {
	e := newEnv(t)
	e.ready()

	overview := e.draft()

	if got := len(e.submissions()); got != 0 {
		t.Fatalf("submissions = %d, want none in the request that drafts", got)
	}
	for _, r := range e.payerRows(overview) {
		if r.Status != clearinghouse.EnrollmentDraft || r.WaitingOn != "" {
			t.Errorf("row = %+v, want a draft", r)
		}
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_requested'`); got != 0 {
		t.Errorf("requested activity rows = %d, want none before anything is sent", got)
	}
}

func TestSend_ARetryAfterTheAnswerWasLostSendsNothingTwice(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.draft()
	allow := e.refuseWrites("UPDATE ON payer_enrollments", "WHEN (NEW.transaction_type = 'claims')")
	e.answers(sendPath, http.StatusInternalServerError)
	if got := e.count(`SELECT count(*) FROM payer_enrollments WHERE status = 'draft'`); got != 4 {
		t.Fatalf("drafts = %d, want all 4: the request is undone", got)
	}
	allow()

	overview := e.send()

	e.sentOnceEach()
	for _, r := range e.payerRows(overview) {
		if r.Status != clearinghouse.EnrollmentClearinghouseAction {
			t.Errorf("row = %+v, want sent", r)
		}
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_requested' AND actor_staff_id = $1 AND jsonb_array_length(diff->'transactionTypes') = 4`, e.Staff.ID); got != 1 {
		t.Errorf("requested activity rows = %d, want 1 naming the Owner and four types", got)
	}
}

func TestSend_ATimeoutKeepsWhatWasSentAndTheRestAsDrafts(t *testing.T) {
	fake := clearinghouse.NewFake()
	e := newEnvWith(t, fake)
	e.ready()
	e.draft()
	clearinghouse.Script(fake, clearinghouse.MethodSubmitEnrollment,
		clearinghouse.Enrollment{ID: e.enrollmentOf(clearinghouse.TransactionClaimStatus), Status: clearinghouse.EnrollmentClearinghouseAction}, nil)
	fake.Fail(clearinghouse.MethodSubmitEnrollment, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: "slow"})

	if body := e.answers(sendPath, http.StatusBadGateway); !strings.Contains(body, "did not answer in time") {
		t.Fatalf("body = %s", body)
	}

	if got := e.count(`SELECT count(*) FROM payer_enrollments WHERE status = 'draft'`); got != 3 {
		t.Fatalf("drafts = %d, want 3", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_requested' AND jsonb_array_length(diff->'transactionTypes') = 1`); got != 1 {
		t.Errorf("requested activity rows = %d, want 1 for the one sent", got)
	}
}

func TestSend_AnUnreachableClearinghouseLeavesTheDrafts(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.draft()
	e.fake.Fail(clearinghouse.MethodRetrieveEnrollment, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: errDown})

	e.answers(sendPath, http.StatusBadGateway)

	if got := len(e.submissions()); got != 0 {
		t.Fatalf("submissions = %d, want none: DoulaCloud could not check what was sent", got)
	}
}

func TestSend_ADraftThatWentLiveMeanwhileIsLiveFromToday(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.draft()
	for range payerenrollment.TransactionTypes {
		clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{Status: clearinghouse.EnrollmentLive}, nil)
	}

	e.send()

	if !e.liveOn(clearinghouse.TransactionClaims, "2027-01-05") || e.liveOn(clearinghouse.TransactionClaims, "2027-01-04") {
		t.Fatal("the enrollment found live does not read as live from the day it was found")
	}
}

func TestSend_NeedsAPayerFromTheListConsentAndADraft(t *testing.T) {
	e := newEnv(t)
	e.fillBillingDetails()
	e.answers(sendPath, http.StatusConflict)
	e.accept()

	e.send()

	if got := len(e.fake.CallLog()); got != 0 {
		t.Fatalf("clearinghouse calls = %d, want none with nothing drafted", got)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url(sendPath), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(payerenrollment.SendRequest{PayerID: "no-such-payer"}))
	reqtest.ExpectStatus(t, http.MethodPost, e.url(sendPath), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
}

func TestSend_ARegistrationLostBeforeTheSendStopsIt(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.draft()
	e.fake.Fail(clearinghouse.MethodFindProvider, &clearinghouse.Error{Kind: clearinghouse.Refused, Message: "no"})

	if body := e.answers(sendPath, http.StatusBadGateway); !strings.Contains(body, "did not take this request") {
		t.Fatalf("body = %s", body)
	}
	if got := len(e.submissions()); got != 0 {
		t.Fatalf("submissions = %d, want none", got)
	}
}

func TestStart_AProviderThatCannotBeKeptFailsTheRequest(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.refuseWrites("INSERT ON clearinghouse_providers", "")

	e.answers(startPath, http.StatusInternalServerError)

	if got := len(e.fake.Calls(clearinghouse.MethodCreateEnrollment)); got != 0 {
		t.Fatalf("CreateEnrollment calls = %d, want none", got)
	}
}

func (e *env) secondPractice() *env {
	e.T.Helper()
	practice := fixture.Practice(e.T, e.DB, fixture.FlagOn(flag.MedicaidBilling))
	owner := fixture.Staff(e.T, e.DB, practice, fixture.Owner())
	other := &env{fake: e.fake, registry: e.registry, store: e.store, Scene: &fixture.Scene{
		T: e.T, DB: e.DB, Srv: e.Srv, Practice: practice, Staff: owner, SignedIn: e.As(owner)}}
	other.ready()
	return other
}

func (e *env) isRefusedTheProvider(calls int) {
	e.T.Helper()
	body := e.answers(startPath, http.StatusConflict)
	if !strings.Contains(body, "cannot enroll this NPI and EIN") || strings.Contains(body, "prv") {
		e.T.Fatalf("body = %s, want a refusal that tells nothing about the record", body)
	}
	log := e.fake.CallLog()[calls:]
	if !slices.EqualFunc(log, []string{clearinghouse.MethodFindProvider}, func(c clearinghouse.FakeCall, m string) bool { return c.Method == m }) {
		e.T.Fatalf("calls = %+v, want the one lookup and nothing registered, drafted, read or sent", log)
	}
	if got := e.count(`SELECT (SELECT count(*) FROM payer_enrollments WHERE practice_id = $1) + (SELECT count(*) FROM clearinghouse_providers WHERE practice_id = $1)`, e.Practice.ID); got != 0 {
		e.T.Fatalf("rows = %d, want none", got)
	}
}

func TestStart_ASecondPracticeWithTheSameNPIAndEINCannotUseTheFirstOnesProvider(t *testing.T) {
	first := newEnv(t)
	first.ready()
	first.start()
	second := first.secondPractice()

	second.isRefusedTheProvider(len(first.fake.CallLog()))
}

func TestStart_ASecondPracticeCannotTakeWhatTheFirstOneRegisteredAndLost(t *testing.T) {
	first := newEnv(t)
	first.ready()
	allow := first.refuseWrites("INSERT ON payer_enrollments", "WHEN (NEW.transaction_type = 'claims')")
	first.answers(startPath, http.StatusInternalServerError)
	allow()
	second := first.secondPractice()

	second.isRefusedTheProvider(len(first.fake.CallLog()))
	first.start()

	first.sentOnceEach()
}

func TestStart_AProviderDoulaCloudDidNotRegisterIsRefused(t *testing.T) {
	e := newEnv(t)
	e.ready()
	clearinghouse.Script(e.fake, clearinghouse.MethodFindProvider, clearinghouse.RegisteredProvider{ID: "prv-by-hand"}, nil)

	e.isRefusedTheProvider(0)
}

func TestStart_AChangedEINRegistersItsOwnProvider(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.start()
	before := e.fake.Calls(clearinghouse.MethodCreateEnrollment)[0].Arg.(clearinghouse.EnrollmentRequest).ProviderID
	e.Exec(`UPDATE practices SET billing_ein = '987654321' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE payer_enrollments SET status = 'rejected' WHERE practice_id = $1`, e.Practice.ID)

	e.start()

	calls := e.fake.Calls(clearinghouse.MethodCreateEnrollment)
	if after := calls[len(calls)-1].Arg.(clearinghouse.EnrollmentRequest).ProviderID; after == before {
		t.Fatalf("provider = %s, want one registered under the new EIN", after)
	}
}
