package payerenrollment_test

import (
	"bytes"
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/webhookarrival"
)

func TestMain(m *testing.M) { os.Exit(testdb.Main(m)) }

// #nosec G101 -- a test signing secret: "whsec_" and the base64 of "test-clearinghouse-secret-key"
const secret = "whsec_dGVzdC1jbGVhcmluZ2hvdXNlLXNlY3JldC1rZXk="

const (
	payer     = "medicaid-ny"
	firstName = "Maya"
)

var now = time.Date(2027, 1, 5, 15, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
	fake     *clearinghouse.Fake
	registry *clearinghouse.Registry
	store    *objectstore.MemoryStore
	npis     npiregistry.Registry
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	return newEnvWith(t, clearinghouse.NewFake(), opts...)
}

func (e *env) url(suffix string) string {
	return e.PracticeURL("/billing-setup/" + suffix)
}

func (e *env) fillBillingDetails() {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(),
		`UPDATE practices SET billing_name = 'Maya Chen Doula Care LLC', billing_address_line1 = '1 Main St',
		        billing_address_locality = 'Rochester', billing_address_region = 'NY', billing_address_postal_code = '146040001',
		        billing_phone = '5855550100', billing_ein = '123456789', billing_npi = '1234567893'
		  WHERE id = $1`, e.Practice.ID); err != nil {
		e.T.Fatal(err)
	}
}

func (e *env) accept() {
	e.T.Helper()
	reqtest.Expect[claimsagreement.Status](e.T, http.MethodPost, e.url("agreement"), http.StatusOK, e.SignedIn,
		reqtest.JSON(claimsagreement.AcceptRequest{BAAVersion: claimsagreement.BAAVersion, ConsentVersion: claimsagreement.ConsentVersion}))
}

func (e *env) ready() {
	e.T.Helper()
	e.fillBillingDetails()
	e.accept()
}

func (e *env) start() payerenrollment.Overview {
	e.T.Helper()
	e.draft()
	return e.send()
}

func (e *env) send() payerenrollment.Overview {
	e.T.Helper()
	return reqtest.Expect[payerenrollment.Overview](e.T, http.MethodPost, e.url("payer-enrollments/send"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.SendRequest{PayerID: payer}))
}

func (e *env) draft() payerenrollment.Overview {
	e.T.Helper()
	return reqtest.Expect[payerenrollment.Overview](e.T, http.MethodPost, e.url("payer-enrollments"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer}))
}

func (e *env) startWith(payerID string) payerenrollment.PayerView {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.url("payer-enrollments"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payerID}))
	overview := reqtest.Expect[payerenrollment.Overview](e.T, http.MethodPost, e.url("payer-enrollments/send"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.SendRequest{PayerID: payerID}))
	return e.payerView(overview, payerID)
}

func (e *env) payerView(o payerenrollment.Overview, payerID string) payerenrollment.PayerView {
	e.T.Helper()
	for _, p := range o.Payers {
		if p.ID == payerID {
			return p
		}
	}
	e.T.Fatalf("payer %s not offered", payerID)
	return payerenrollment.PayerView{}
}

func (e *env) read() payerenrollment.Overview {
	e.T.Helper()
	return reqtest.Expect[payerenrollment.Overview](e.T, http.MethodGet, e.url("payer-enrollments"), http.StatusOK, e.SignedIn)
}

func (e *env) payerRows(o payerenrollment.Overview) []payerenrollment.Row {
	for _, p := range o.Payers {
		if p.ID == payer {
			return p.Enrollments
		}
	}
	e.T.Fatalf("payer %s not offered", payer)
	return nil
}

func (e *env) count(query string, args ...any) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, query, args...)
}

func (e *env) refused(want string) {
	e.T.Helper()
	body := reqtest.ExpectBody(e.T, http.MethodPost, e.url("payer-enrollments"), http.StatusConflict, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer}))
	if !strings.Contains(string(body), want) {
		e.T.Fatalf("refusal = %s, want it to say %q", body, want)
	}
	if n := len(e.fake.CallLog()); n != 0 {
		e.T.Fatalf("clearinghouse calls = %d, want none", n)
	}
}

func TestStart_RefusedUntilTheAgreementIsAccepted(t *testing.T) {
	e := newEnv(t)
	e.fillBillingDetails()

	e.refused("The business associate agreement has not been accepted")
}

func TestStart_RefusedWhileConsentIsWithdrawn(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.MoveClockTo(now.Add(time.Minute))
	reqtest.Expect[claimsagreement.Status](t, http.MethodPost, e.url("signing-consent/withdraw"), http.StatusOK, e.SignedIn)

	e.refused("Consent for the clearinghouse")
	if got := e.count(`SELECT count(*) FROM payer_enrollments`); got != 0 {
		t.Fatalf("enrollments = %d, want none", got)
	}
}

func TestStart_NamesTheMissingBillingDetailsBeforeSendingAnything(t *testing.T) {
	e := newEnv(t)
	e.accept()

	e.refused("NPI")
	overview := e.read()
	if len(overview.Missing) == 0 {
		t.Fatal("the section did not name the missing details")
	}
	if !strings.Contains(strings.Join(overview.Missing, ","), "billing address") {
		t.Fatalf("missing = %v, want the billing address named", overview.Missing)
	}
}

func TestMissing_AsksForTheNineDigitZIPAClaimNeeds(t *testing.T) {
	const wantFullZIP = "nine-digit ZIP code"
	for zip, want := range map[string]string{
		"146040001": "", "14604-0001": "", " 14604-0001 ": "",
		"14604": wantFullZIP, "14604-0000": wantFullZIP, "146049999": wantFullZIP,
		"14604 0001": wantFullZIP, "": "billing address",
	} {
		got := strings.Join(payerenrollment.Missing(practicebilling.Details{
			BillingName: "Maya Chen Doula Care LLC", NPI: "1234567893", EIN: "123456789", Phone: "5855550100",
			AddressLine1: "1 Main St", AddressLocality: "Rochester", AddressRegion: "NY", AddressPostalCode: zip,
		}), ", ")
		if got != want {
			t.Errorf("ZIP %q: missing = %q, want %q", zip, got, want)
		}
	}
}

func TestStart_AskForOnePayerNotInTheRatesFile(t *testing.T) {
	e := newEnv(t)
	e.ready()

	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments"), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: "no-such-payer"}))
}

func TestStart_RequestsEachTransactionTypeOnceAndRegistersTheProviderOnce(t *testing.T) {
	e := newEnv(t)
	e.ready()

	overview := e.start()

	rows := e.payerRows(overview)
	if len(rows) != 4 {
		t.Fatalf("rows = %+v, want one per transaction type", rows)
	}
	for _, r := range rows {
		if r.Status != "clearinghouse_action_required" || r.WaitingOn != payerenrollment.WaitingOnClearinghouse || r.Since == "" {
			t.Errorf("row %+v, want waiting on the clearinghouse with a time", r)
		}
	}
	calls := e.fake.Calls(clearinghouse.MethodCreateEnrollment)
	if len(calls) != 4 {
		t.Fatalf("CreateEnrollment calls = %d, want 4", len(calls))
	}
	registered := e.fake.Calls(clearinghouse.MethodRegisterProvider)
	if len(registered) != 1 {
		t.Fatalf("RegisterProvider calls = %d, want 1", len(registered))
	}
	reg := registered[0].Arg.(clearinghouse.ProviderRegistration)
	if reg.PracticeID != e.Practice.ID || reg.Provider.NPI != "1234567893" || reg.Provider.TaxID != "123456789" {
		t.Errorf("registration = %+v, want the Practice and its details", reg)
	}
	for _, c := range calls {
		got := c.Arg.(clearinghouse.EnrollmentRequest)
		if got.ProviderID == "" || got.Contact.FirstName != firstName || got.Contact.Address.City != "Rochester" || got.PayerID != "MCDNY" {
			t.Errorf("request = %+v, want the registered provider and the Practice's details", got)
		}
	}
	if got := len(e.fake.Calls(clearinghouse.MethodSubmitEnrollment)); got != 4 {
		t.Fatalf("SubmitEnrollment calls = %d, want 4", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE practice_id = $1 AND action = 'payer_enrollment_requested' AND actor_staff_id = $2`,
		e.Practice.ID, e.Staff.ID); got != 1 {
		t.Fatalf("request activity rows = %d, want 1 naming the Owner", got)
	}
}

func TestStart_PressedAgainAsksForNothing(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.start()

	overview := e.start()

	if got := len(e.fake.Calls(clearinghouse.MethodCreateEnrollment)); got != 4 {
		t.Fatalf("CreateEnrollment calls = %d, want still 4", got)
	}
	if len(e.payerRows(overview)) != 4 {
		t.Fatalf("rows = %+v", e.payerRows(overview))
	}
}

type answersNow struct{ e *env }

func (a answersNow) Lookup(ctx context.Context, npi string) (npiregistry.Entry, error) {
	return a.e.npis.Lookup(ctx, npi) //nolint:wrapcheck // the fake's own error
}

func newEnvWith(t *testing.T, fake *clearinghouse.Fake, opts ...fixture.SceneOption) *env {
	t.Helper()
	return newEnvAsking(t, fake, func(e *env) npiregistry.Registry { return answersNow{e} }, opts...)
}

func newEnvAsking(t *testing.T, fake *clearinghouse.Fake, registry func(*env) npiregistry.Registry, opts ...fixture.SceneOption) *env {
	t.Helper()
	e := &env{
		fake: fake, registry: clearinghouse.NewRegistry(), store: objectstore.NewMemoryStore(),
		npis: &npiregistry.Fake{Entry: npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Organization, Name: "MAYA CHEN DOULA CARE"}},
	}
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
		claimsagreement.Mount(g, ir)
		payerenrollment.Mount(g, ir, e.fake, registry(e), e.registry, e.store)
		engagement.Mount(g, ir, engagement.WithEligibility(engagement.NewEligibility(e.fake, payerenrollment.Enrollment{})))
	}
	defaults := []fixture.SceneOption{fixture.At(now), fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling))}
	if len(opts) == 0 {
		defaults = append(defaults, fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Chen")))
	}
	opts = append(defaults, opts...)
	e.Scene = fixture.NewScene(t, mount, opts...)
	return e
}

func TestAdminMayStartAndADoulaMayNot(t *testing.T) {
	admin := newEnv(t, fixture.SignedInAs(fixture.Admin()))
	admin.fillBillingDetails()
	// An Admin cannot accept the agreement, so an Owner's acceptance is seeded.
	seedAcceptance(t, admin)
	if got := admin.start(); len(admin.payerRows(got)) != 4 {
		t.Fatalf("Admin start = %+v", got)
	}

	doula := newEnv(t, fixture.SignedInAs(fixture.Doula()))
	reqtest.ExpectStatus(t, http.MethodGet, doula.url("payer-enrollments"), http.StatusForbidden, doula.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, doula.url("payer-enrollments"), http.StatusForbidden, doula.SignedIn,
		reqtest.JSON(payerenrollment.StartRequest{PayerID: payer}))
}

func seedAcceptance(t *testing.T, e *env) {
	t.Helper()
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
		 VALUES ($1, 'practice', $1, 'baa_accepted', $2::jsonb, 'staff', $3, $4)`,
		e.Practice.ID, `{"baaVersion":"`+claimsagreement.BAAVersion+`","consentVersion":"`+claimsagreement.ConsentVersion+`","ipAddress":""}`, e.Staff.ID, now); err != nil {
		t.Fatal(err)
	}
}

// webhook posts a signed enrollment event through the real intake, on the
// app-role connection, as the clearinghouse would.
func (e *env) webhook(eventID, name, enrollmentID string) int {
	e.T.Helper()
	return e.webhookAt(now, eventID, name, enrollmentID)
}

func (e *env) webhookAt(now time.Time, eventID, name, enrollmentID string) int {
	e.T.Helper()
	handler := webhookarrival.Record(e.DB.App, webhookarrival.Stedi,
		clearinghouse.WebhookHandler(e.DB.App, e.fake, secret, clearinghouse.Test, e.registry))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r.WithContext(clock.Into(r.Context(), func() time.Time { return now })))
	}))
	e.T.Cleanup(srv.Close)
	body := []byte(`{"id":"evt","object":"v1.event","environment":"TEST","created":"2027-01-05T14:59:00Z","type":"` + name +
		`","resource":{"id":"` + enrollmentID + `","type":"enrollment"},"relatedResources":[{"id":"` + enrollmentID + `","type":"enrollment"}]}`)
	req, err := http.NewRequestWithContext(context.Background(), http.MethodPost, srv.URL, bytes.NewReader(body))
	if err != nil {
		e.T.Fatal(err)
	}
	header, err := clearinghouse.SignWebhook(secret, eventID, now, body)
	if err != nil {
		e.T.Fatal(err)
	}
	req.Header = header
	resp, err := srv.Client().Do(req)
	if err != nil {
		e.T.Fatal(err)
	}
	_ = resp.Body.Close()
	return resp.StatusCode
}

func filedEnv(t *testing.T) (*env, *clearinghouse.Fake) {
	t.Helper()
	fake := clearinghouse.NewFake()
	e := newEnvWith(t, fake)
	e.ready()
	e.start()
	return e, fake
}

func (e *env) enrollmentOf(kind string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT enrollment_id FROM payer_enrollments WHERE practice_id = $1 AND transaction_type = $2 ORDER BY requested_at DESC LIMIT 1`,
		e.Practice.ID, kind)
}

func (e *env) liveOn(kind, date string) bool {
	e.T.Helper()
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))
	live, err := payerenrollment.LiveOn(e.T.Context(), tx, e.Practice.ID, payer, kind, date)
	if rollbackErr := tx.Rollback(); err != nil || rollbackErr != nil {
		e.T.Fatal(err, rollbackErr)
	}
	return live
}

func TestWebhook_GoingLiveIsMirroredWithWhoAndWhen(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	if e.liveOn(clearinghouse.TransactionClaims, "2027-01-06") {
		t.Fatal("an enrollment not yet live reads as live")
	}
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentLive}, nil)

	if got := e.webhook("msg_1", "enrollment.activated", id); got != http.StatusOK {
		t.Fatalf("status = %d, want 200", got)
	}

	rows := e.payerRows(e.read())
	var claims payerenrollment.Row
	for _, r := range rows {
		if r.TransactionType == clearinghouse.TransactionClaims {
			claims = r
		}
	}
	if claims.Status != "live" || claims.WaitingOn != "" || claims.Since != "2027-01-05T15:00:00Z" {
		t.Fatalf("claims row = %+v, want live since the event", claims)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE practice_id = $1 AND action = 'payer_enrollment_status_changed' AND actor_kind = 'system'`, e.Practice.ID); got != 1 {
		t.Fatalf("status activity rows by DoulaCloud = %d, want 1", got)
	}
	if !e.liveOn(clearinghouse.TransactionClaims, "2027-01-05") || !e.liveOn(clearinghouse.TransactionClaims, "2027-06-01") {
		t.Fatal("a live enrollment does not read as live from the day it went live")
	}
	if e.liveOn(clearinghouse.TransactionClaims, "2027-01-04") || e.liveOn(clearinghouse.TransactionEligibility, "2027-01-06") {
		t.Fatal("live read for a day before it went live, or for a type that is not live")
	}
}

func TestWebhook_GoingLiveInThePracticeEveningIsLiveOnThePracticeDay(t *testing.T) {
	e, fake := filedEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentLive}, nil)

	evening := time.Date(2027, 1, 6, 2, 0, 0, 0, time.UTC)
	if got := e.webhookAt(evening, "msg_1", "enrollment.activated", id); got != http.StatusOK {
		t.Fatalf("status = %d, want 200", got)
	}

	if !e.liveOn(clearinghouse.TransactionClaims, "2027-01-05") {
		t.Fatal("an enrollment that went live at 9 pm on Jan 5 in the Practice's zone is not live on Jan 5")
	}
}

func TestWebhook_ARedeliveryAndAnUnknownEnrollmentChangeNothing(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentLive}, nil)
	e.webhook("msg_1", "enrollment.activated", id)

	if got := e.webhook("msg_1", "enrollment.activated", id); got != http.StatusOK {
		t.Fatalf("redelivery status = %d", got)
	}
	if got := e.webhook("msg_2", "enrollment.updated", "someone-elses"); got != http.StatusOK {
		t.Fatalf("unknown enrollment status = %d", got)
	}

	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_status_changed'`); got != 1 {
		t.Fatalf("status activity rows = %d, want 1", got)
	}
}

func TestWebhook_AnUnreachableClearinghouseAsksForTheEventAgain(t *testing.T) {
	e, fake := filedEnv(t)
	fake.Fail(clearinghouse.MethodRetrieveEnrollment, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: errDown})

	if got := e.webhook("msg_1", "enrollment.updated", e.enrollmentOf(clearinghouse.TransactionClaims)); got != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500 so the event comes again", got)
	}
}

func TestWebhook_ARejectionShowsTheReasonAndSendAgainIsANewRequest(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentRejected, Note: "The NPI does not match the tax ID"}, nil)
	e.webhook("msg_1", "enrollment.rejected", id)

	var rejected payerenrollment.Row
	for _, r := range e.payerRows(e.read()) {
		if r.TransactionType == clearinghouse.TransactionClaims {
			rejected = r
		}
	}
	if rejected.Status != "rejected" || rejected.Note != "The NPI does not match the tax ID" || !rejected.CanSendAgain {
		t.Fatalf("row = %+v, want rejected with the reason and Send again", rejected)
	}

	before := len(fake.Calls(clearinghouse.MethodCreateEnrollment))
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/"+rejected.ID+"/send-again"), http.StatusOK, e.SignedIn)
	if got := len(fake.Calls(clearinghouse.MethodCreateEnrollment)); got != before+1 {
		t.Fatalf("CreateEnrollment calls = %d, want one more", got)
	}
	for _, r := range e.payerRows(e.send()) {
		if r.TransactionType == clearinghouse.TransactionClaims && (r.Status == "rejected" || r.CanSendAgain || r.ID == rejected.ID) {
			t.Fatalf("claims row = %+v, want the new request, not the rejected one", r)
		}
	}
	if got := e.count(`SELECT count(*) FROM payer_enrollments WHERE transaction_type = 'claims'`); got != 2 {
		t.Fatalf("claims rows = %d, want the old one kept as history and a new one", got)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/"+rejected.ID+"/send-again"), http.StatusOK, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/00000000-0000-0000-0000-000000000000/send-again"), http.StatusNotFound, e.SignedIn)
}

func TestWebhook_LeavingLiveEndsIt(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionRemittance)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentLive}, nil)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentCanceled}, nil)
	e.webhook("msg_1", "enrollment.activated", id)
	e.webhook("msg_2", "enrollment.updated", id)

	if e.liveOn(clearinghouse.TransactionRemittance, "2027-01-05") {
		t.Fatal("a canceled enrollment reads as live on the day it ended")
	}
	if got := e.count(`SELECT count(*) FROM payer_enrollments WHERE status = 'canceled' AND ended_on = '2027-01-05'`); got != 1 {
		t.Fatalf("ended rows = %d, want 1", got)
	}
}

func TestWebhook_TasksTheClearinghouseReportsAreKeptForTheTaskScreen(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	task := clearinghouse.EnrollmentTask{ID: "tsk-1", ResponsibleParty: clearinghouse.TaskForProvider, Instructions: "Sign the form",
		Fields: []clearinghouse.TaskField{{Key: formKey, Type: clearinghouse.FieldDocument}}, Links: []clearinghouse.TaskLink{{Label: portalLabel, URL: portalURL}}}
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentProviderAction, Tasks: []clearinghouse.EnrollmentTask{task}}, nil)
	task.Complete = true
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentProvisioning, Tasks: []clearinghouse.EnrollmentTask{task}}, nil)

	e.webhook("msg_1", "enrollment.task.assigned", id)
	var waiting payerenrollment.Row
	for _, r := range e.payerRows(e.read()) {
		if r.TransactionType == clearinghouse.TransactionClaims {
			waiting = r
		}
	}
	if waiting.WaitingOn != payerenrollment.WaitingOnYou {
		t.Fatalf("row = %+v, want waiting on you", waiting)
	}
	if got := e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE task_id = 'tsk-1' AND NOT complete AND responsible_party = 'provider'`); got != 1 {
		t.Fatalf("open task rows = %d, want 1", got)
	}

	e.webhook("msg_2", "enrollment.task.completed", id)
	if got := e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE task_id = 'tsk-1' AND complete AND completed_at IS NOT NULL`); got != 1 {
		t.Fatalf("completed task rows = %d, want the same row completed", got)
	}
}

func TestNobodyIsEmailedAboutTimePassing(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentProvisioning}, nil)
	e.webhook("msg_1", "enrollment.updated", id)

	for _, r := range e.payerRows(e.read()) {
		if r.TransactionType == clearinghouse.TransactionClaims && r.WaitingOn != payerenrollment.WaitingOnPayer {
			t.Fatalf("row = %+v, want waiting on the payer", r)
		}
	}
	if got := e.count(`SELECT count(*) FROM staff_notice_outbox WHERE practice_id = $1`, e.Practice.ID); got != 0 {
		t.Fatalf("staff notices = %d, want none", got)
	}
}

func TestWithdrawingConsentLeavesARecordForTheOperatorToTellTheClearinghouse(t *testing.T) {
	e := newEnv(t)
	e.accept()

	e.MoveClockTo(now.Add(time.Minute))
	reqtest.Expect[claimsagreement.Status](t, http.MethodPost, e.url("signing-consent/withdraw"), http.StatusOK, e.SignedIn)
	reqtest.Expect[claimsagreement.Status](t, http.MethodPost, e.url("signing-consent/withdraw"), http.StatusOK, e.SignedIn)

	if got := e.count(`SELECT count(*) FROM clearinghouse_consent_withdrawals WHERE practice_id = $1 AND withdrawn_by = $2 AND clearinghouse_told_at IS NULL`,
		e.Practice.ID, e.Staff.ID); got != 1 {
		t.Fatalf("withdrawal notices = %d, want 1", got)
	}
}

func TestRLS_APracticeSeesOnlyItsOwnEnrollments(t *testing.T) {
	db := testdb.New(t)
	a, b := fixture.Practice(t, db), fixture.Practice(t, db)
	for _, p := range []fixture.PracticeRecord{a, b} {
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, enrollment_id)
			 VALUES ($1, 'medicaid-ny', 'claims', 'live', now(), now(), 'enr-' || $2::text)`, p.ID, p.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Admin.ExecContext(t.Context(), `INSERT INTO clearinghouse_providers (practice_id, provider_id) VALUES ($1, 'prv-' || $2::text)`, p.ID, p.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, first_seen_at) VALUES ($1, 'e', 't', 'provider', now())`, p.ID); err != nil {
			t.Fatal(err)
		}
	}

	for _, table := range []string{"payer_enrollments", "clearinghouse_providers", "payer_enrollment_tasks", "clearinghouse_consent_withdrawals"} {
		if n := testdb.Scalar[int](t, db.App, `SELECT count(*) FROM `+table); n != 0 {
			t.Fatalf("%s rows with no session variable = %d, want 0", table, n)
		}
		tx := db.BeginAs(t, testdb.Practice(a.ID))
		want := 1
		if table == "clearinghouse_consent_withdrawals" {
			want = 0
		}
		n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM `+table)
		if err := tx.Rollback(); err != nil {
			t.Fatal(err)
		}
		if n != want {
			t.Fatalf("%s rows as Practice A = %d, want %d", table, n, want)
		}
	}
}

func TestStart_RefusesABodyItCannotRead(t *testing.T) {
	e := newEnv(t)
	e.ready()

	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments"), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
}

func TestStart_ARequesterWithOneNameIsSentAsBothNames(t *testing.T) {
	fake := clearinghouse.NewFake()
	e := newEnvWith(t, fake, fixture.SignedInAs(fixture.Owner(), fixture.StaffName(firstName)))
	e.ready()
	e.start()

	got := fake.Calls(clearinghouse.MethodCreateEnrollment)[0].Arg.(clearinghouse.EnrollmentRequest).Contact
	if got.FirstName != firstName || got.LastName != firstName {
		t.Fatalf("contact = %+v, want the one name as both", got)
	}
}

func TestStart_NamesTheOneDetailThatIsMissing(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.Exec(`UPDATE practices SET billing_phone = NULL WHERE id = $1`, e.Practice.ID)

	e.refused("Add your Practice's phone number in Billing details")
}

func TestSendAgain_RefusesAnEnrollmentThatIsNotRejectedOrCanceled(t *testing.T) {
	e, _ := filedEnv(t)
	live := e.payerRows(e.read())[0]

	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/"+live.ID+"/send-again"), http.StatusConflict, e.SignedIn)
}

func TestWebhook_AChangedNoteWithTheSameStatusKeepsTheSinceDate(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentClearinghouseAction, Note: "Waiting on the state"}, nil)

	e.webhook("msg_1", "enrollment.updated", id)

	for _, r := range e.payerRows(e.read()) {
		if r.TransactionType == clearinghouse.TransactionClaims && (r.Note != "Waiting on the state" || r.Since != "2027-01-05T15:00:00Z") {
			t.Fatalf("row = %+v, want the new note and the original since", r)
		}
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'payer_enrollment_status_changed'`); got != 0 {
		t.Fatalf("status activity rows = %d, want none for an unchanged status", got)
	}
}

func TestMissing_NamesWhatIsBlank(t *testing.T) {
	e := newEnv(t)
	e.accept()
	got := e.read().Missing
	if len(got) != 5 {
		t.Fatalf("missing = %v, want all five details named", got)
	}
}

func TestSend_AZoneThatWillNotLoadWritesNothing(t *testing.T) {
	e := newEnv(t)
	e.ready()
	e.draft()
	if _, err := e.DB.Admin.ExecContext(t.Context(), `DELETE FROM clearinghouse_providers`); err != nil {
		t.Fatal(err)
	}
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Nowhere/Atlantis")

	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/send"), http.StatusInternalServerError, e.SignedIn,
		reqtest.JSON(payerenrollment.SendRequest{PayerID: payer}))

	if n := e.count(`SELECT count(*) FROM clearinghouse_providers`); n != 0 {
		t.Fatalf("providers kept = %d, want none", n)
	}
}
