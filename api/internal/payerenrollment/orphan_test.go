package payerenrollment_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/reqtest"
)

// orphan files an enrollment at the clearinghouse for the Practice's own NPI
// and EIN that no row records.
func (e *env) orphan(chPayer, kind string) clearinghouse.Enrollment {
	e.T.Helper()
	filed, err := e.fake.CreateEnrollment(e.T.Context(), clearinghouse.EnrollmentRequest{
		Provider: clearinghouse.Provider{NPI: "1234567893", TaxID: "123456789"}, ProviderID: "prv-orphan",
		PayerID: chPayer, Transactions: []string{kind},
	})
	if err != nil {
		e.T.Fatal(err)
	}
	return filed
}

func (e *env) created() []clearinghouse.EnrollmentRequest {
	var out []clearinghouse.EnrollmentRequest
	for _, c := range e.fake.Calls(clearinghouse.MethodCreateEnrollment) {
		out = append(out, c.Arg.(clearinghouse.EnrollmentRequest))
	}
	return out
}

func (e *env) startAnswers(status int) string {
	e.T.Helper()
	return string(reqtest.ExpectBody(e.T, http.MethodPost, e.url("payer-enrollments"), status, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer})))
}

func TestStart_ARetryAfterTheIdCouldNotBeWrittenFindsWhatWasFiledAndCreatesNothingTwice(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.Exec(`CREATE FUNCTION refuse_id() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'disk full'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_id BEFORE UPDATE ON payer_enrollments FOR EACH ROW
	        WHEN (NEW.transaction_type = 'claims') EXECUTE FUNCTION refuse_id()`)

	e.startAnswers(http.StatusInternalServerError)

	if got := e.count(`SELECT count(*) FROM payer_enrollments`); got != 0 {
		t.Fatalf("rows after the failed write = %d, want none: the whole request is undone", got)
	}
	filed := e.created()
	if len(filed) != 3 {
		t.Fatalf("CreateEnrollment calls = %d, want the three filed before the failure", len(filed))
	}
	remote, err := e.fake.ListEnrollments(t.Context(), clearinghouse.EnrollmentQuery{
		ProviderNPI: filed[0].Provider.NPI, ProviderTaxID: filed[0].Provider.TaxID, PayerIDs: []string{filed[0].PayerID}})
	if err != nil || len(remote) != 3 {
		t.Fatalf("orphans = %+v, %v, want 3", remote, err)
	}
	e.Exec(`DROP TRIGGER refuse_id ON payer_enrollments`)

	overview := e.start()

	if rows := e.payerRows(overview); len(rows) != 4 {
		t.Fatalf("rows = %+v, want one per transaction type", rows)
	}
	calls := e.created()
	if len(calls) != 4 || !slices.Equal(calls[3].Transactions, []string{clearinghouse.TransactionRemittance}) {
		t.Fatalf("CreateEnrollment calls = %+v, want only the never-filed remittance added by the retry", calls)
	}
	if calls[3].ProviderID != remote[0].ProviderID {
		t.Errorf("provider = %q, want the one already registered, %q", calls[3].ProviderID, remote[0].ProviderID)
	}
	for _, orphan := range remote {
		if got := e.enrollmentOf(orphan.Transactions[0]); got != orphan.ID {
			t.Errorf("%s holds %s, want the enrollment filed first, %s", orphan.Transactions[0], got, orphan.ID)
		}
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_found' AND actor_staff_id = $1 AND jsonb_array_length(diff->'transactionTypes') = 3`, e.Staff.ID); got != 1 {
		t.Errorf("found activity rows = %d, want 1 naming the Owner and three types", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_requested' AND diff->'transactionTypes' = '["remittance"]'`); got != 1 {
		t.Errorf("requested activity rows = %d, want 1 for remittance alone", got)
	}
}

func TestStart_OfSeveralOrphansTheOldestOpenOneForThePayerIsKept(t *testing.T) {
	e := newEnv(t)
	e.ready()
	kind := clearinghouse.TransactionRemittance
	for _, status := range []clearinghouse.EnrollmentStatus{clearinghouse.EnrollmentRejected, clearinghouse.EnrollmentCanceled, clearinghouse.EnrollmentDraft} {
		clearinghouse.Script(e.fake, clearinghouse.MethodCreateEnrollment, clearinghouse.Enrollment{ID: "enr-" + string(status), Status: status}, nil)
		e.orphan("MCDNY", kind)
	}
	e.orphan("87726", kind)
	oldest := e.orphan("MCDNY", kind)
	e.orphan("MCDNY", kind)
	before := len(e.created())

	e.start()

	if got := e.enrollmentOf(kind); got != oldest.ID {
		t.Fatalf("remittance holds %s, want %s", got, oldest.ID)
	}
	calls := e.created()[before:]
	if len(calls) != 3 {
		t.Fatalf("CreateEnrollment calls = %d, want the other three types", len(calls))
	}
	for _, c := range calls {
		if c.ProviderID != "prv-orphan" {
			t.Errorf("%v was sent with provider %q, want the one the orphan names", c.Transactions, c.ProviderID)
		}
	}
}

func TestStart_AnOrphanThatWentLiveMeanwhileIsLiveFromToday(t *testing.T) {
	e := newEnv(t)
	e.ready()
	clearinghouse.Script(e.fake, clearinghouse.MethodCreateEnrollment, clearinghouse.Enrollment{ID: "enr-live", Status: clearinghouse.EnrollmentLive}, nil)
	e.orphan("MCDNY", clearinghouse.TransactionClaims)

	e.start()

	if !e.liveOn(clearinghouse.TransactionClaims, "2027-01-05") || e.liveOn(clearinghouse.TransactionClaims, "2027-01-04") {
		t.Fatal("the enrollment found live does not read as live from the day it was found")
	}
	if e.liveOn(clearinghouse.TransactionEligibility, "2027-01-05") {
		t.Fatal("an enrollment just filed reads as live")
	}
}

func TestStart_AnotherPracticesEnrollmentIsNotAnOrphan(t *testing.T) {
	e := newEnv(t)
	e.ready()
	theirs := e.orphan("MCDNY", clearinghouse.TransactionClaims)
	other := fixture.Practice(t, e.DB)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, enrollment_id)
	        VALUES ($1, 'medicaid-ny', 'claims', 'live', now(), now(), $2)`, other.ID, theirs.ID)

	e.start()

	if got := e.enrollmentOf(clearinghouse.TransactionClaims); got == theirs.ID {
		t.Fatal("the Practice took an enrollment another Practice holds")
	}
}

func TestStart_SendsNothingWhenItCannotLookForAnEarlierRequest(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.fake.Fail(clearinghouse.MethodListEnrollments, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: "slow"})

	if body := e.startAnswers(http.StatusBadGateway); !strings.Contains(body, "Nothing was sent") {
		t.Fatalf("body = %s", body)
	}

	if got := len(e.created()); got != 0 {
		t.Fatalf("CreateEnrollment calls = %d, want none", got)
	}
	if got := e.count(`SELECT count(*) FROM payer_enrollments`); got != 0 {
		t.Fatalf("reservations = %d, want none left to block a retry", got)
	}
}
