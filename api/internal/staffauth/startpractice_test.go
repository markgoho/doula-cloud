package staffauth_test

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// #3377: a signed-in identity that belongs to no Practice starts one with
// the session cookie it holds, because the browser dropped its Identity
// Platform credential at sign-in and has no ID token to send.

const (
	strandedAccountUID   = "signed-in-no-practice"
	strandedAccountEmail = "  Jamie@Example.COM "
	startPracticePath    = "/api/staff/practice"
	identityPath         = "/api/staff/identity"
)

type startPracticeEnv struct {
	DB       *testdb.DB
	Srv      *httptest.Server
	Accounts *authntest.FakeAccountManager
}

func newStartPracticeEnv(t *testing.T) *startPracticeEnv {
	t.Helper()
	db := testdb.New(t)
	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(strandedAccountUID, strandedAccountEmail, true)
	mux := http.NewServeMux()
	g := staffauth.NewGatedRouter(mux, db.App)
	ir := idempotency.NewRouter(g, db.App)
	staffauth.Mount(g, ir, db.App, authntest.Verifier{}, accounts, tasknudge.NoOpEnqueuer{}, neverSuppressed, objectstore.NewMemoryStore(), offer.WithdrawForDeparture, nil)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return &startPracticeEnv{DB: db, Srv: srv, Accounts: accounts}
}

func (e *startPracticeEnv) start(t *testing.T, token string, body staffauth.SignupRequest) *http.Response {
	t.Helper()
	if body.Timezone == "" {
		body.Timezone = signupZone
	}
	return reqtest.Post(t, e.Srv.URL+startPracticePath, reqtest.JSON(body), reqtest.Session(token))
}

// identity reads who the session at token says is signed in, and requires
// the 200.
func (e *startPracticeEnv) identity(t *testing.T, token string) staffauth.IdentityResponse {
	t.Helper()
	return reqtest.Expect[staffauth.IdentityResponse](t, http.MethodGet, e.Srv.URL+identityPath, http.StatusOK, reqtest.Session(token))
}

// startCreated starts a Practice for the identity at token and requires
// the 201.
func (e *startPracticeEnv) startCreated(t *testing.T, token, workState string) staffauth.SignupResponse {
	t.Helper()
	resp := e.start(t, token, staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: workState})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	return reqtest.Decode[staffauth.SignupResponse](t, resp)
}

func TestIdentityHandler_AnswersAnIdentityWithNoStaffRow(t *testing.T) {
	e := newStartPracticeEnv(t)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)

	if out := e.identity(t, token); out != (staffauth.IdentityResponse{Email: jamieEmail, EmailVerified: true}) {
		t.Fatalf("identity = %+v, want the normalized address, verified, and no name", out)
	}
}

func TestIdentityHandler_SaysWhenTheAddressIsNotVerified(t *testing.T) {
	e := newStartPracticeEnv(t)
	e.Accounts.Seed(strandedAccountUID, strandedAccountEmail, false)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)

	if out := e.identity(t, token); out.EmailVerified {
		t.Fatalf("identity = %+v, want an address that is not verified", out)
	}
}

func TestIdentityHandler_CarriesTheNameAStaffRowHolds(t *testing.T) {
	e := newStartPracticeEnv(t)
	testdb.SeedStaff(t, e.DB, strandedAccountUID)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)

	out := e.identity(t, token)
	if out.FirstName != "Test" || out.LastName != "Staff "+strandedAccountUID {
		t.Fatalf("identity = %+v, want the Staff row's name", out)
	}
	if out.PracticeCount != 0 {
		t.Fatalf("practiceCount = %d, want 0 with no Membership", out.PracticeCount)
	}
}

func TestIdentityHandler_CountsThePracticesAndSaysTheWorkState(t *testing.T) {
	e := newStartPracticeEnv(t)
	_, staffID := testdb.SeedStaffAtNewPractice(t, e.DB, strandedAccountUID, []string{doulaRole}, contractorType)
	want := testdb.Scalar[string](t, e.DB.Admin, `SELECT work_state FROM staff WHERE id = $1`, staffID)

	out := e.identity(t, authntest.SeedSession(t, e.DB.App, strandedAccountUID))
	if out.PracticeCount != 1 || out.WorkState != want {
		t.Fatalf("identity = %+v, want one Practice and work state %q", out, want)
	}
}

// #4864: a contractor Doula sets up a Practice of their own. The Practice
// they work at keeps its Membership and gains no record of the new one.
func TestStartPracticeHandler_StartsAnotherForSomeoneAlreadyAtAPractice(t *testing.T) {
	e := newStartPracticeEnv(t)
	agencyID, staffID := testdb.SeedStaffAtNewPractice(t, e.DB, strandedAccountUID, []string{doulaRole}, contractorType)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)
	person := `SELECT first_name || last_name || work_state || work_state_reported_at::text FROM staff WHERE id = $1`
	agencyRows := `SELECT count(*) FROM activity WHERE practice_id = $1`
	before := testdb.Scalar[string](t, e.DB.Admin, person, staffID)
	loggedBefore := testdb.Scalar[int](t, e.DB.Admin, agencyRows, agencyID)

	resp := e.start(t, token, staffauth.SignupRequest{
		PracticeName: "Own Practice", FirstName: jamieName, LastName: ownerLastName, WorkState: "VT", PracticeCount: 1,
	})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	out := reqtest.Decode[staffauth.SignupResponse](t, resp)

	if out.StaffID != staffID || out.PracticeID == agencyID {
		t.Fatalf("created = %+v, want a new Practice for the same person", out)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT employment_type::text FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, agencyID, staffID); got != contractorType {
		t.Fatalf("employment type at the first Practice = %q, want it unchanged", got)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT quantity FROM credit_ledger WHERE practice_id = $1 AND granted_to_staff_id = $2`, out.PracticeID, staffID); got != 3 {
		t.Fatalf("free Credits = %d, want 3", got)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, person, staffID); got != before {
		t.Fatalf("person = %q, want %q: the form did not ask", got, before)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, agencyRows, agencyID); got != loggedBefore {
		t.Fatalf("the first Practice's activity rows = %d, want %d", got, loggedBefore)
	}

	// The same press again, after an answer that was lost.
	token = authntest.SeedSession(t, e.DB.App, strandedAccountUID)
	again := e.start(t, token, staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "VT", PracticeCount: 1})
	defer again.Body.Close()
	reqtest.RequireStatus(t, again, http.StatusConflict)
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practice_memberships WHERE staff_id = $1`, staffID); got != 2 {
		t.Fatalf("Practices = %d, want 2", got)
	}
}

func TestIdentityHandler_RefusesNoSession(t *testing.T) {
	e := newStartPracticeEnv(t)
	reqtest.ExpectStatus(t, http.MethodGet, e.Srv.URL+identityPath, http.StatusUnauthorized)
}

func TestIdentityHandler_AccountLookupFailure(t *testing.T) {
	e := newStartPracticeEnv(t)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)
	e.Accounts.Err = errors.New("identity platform unreachable")

	resp := reqtest.Get(t, e.Srv.URL+identityPath, reqtest.Session(token))
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusInternalServerError)
}

func TestStartPracticeHandler_CreatesAPracticeForAnIdentityWithNoStaffRow(t *testing.T) {
	e := newStartPracticeEnv(t)
	token := authntest.SeedSessionWithSecondFactor(t, e.DB.App, strandedAccountUID, true)

	resp := e.start(t, token, staffauth.SignupRequest{
		PracticeName: "Signed In Practice", FirstName: jamieName, LastName: ownerLastName, WorkState: "NY",
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusCreated)
	out := reqtest.Decode[staffauth.SignupResponse](t, resp)

	email := testdb.Scalar[string](t, e.DB.Admin, `SELECT email FROM staff WHERE id = $1`, out.StaffID)
	if email != jamieEmail {
		t.Fatalf("staff.email = %q, want the account's address %q", email, jamieEmail)
	}
	roles := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT array_length(roles, 1) FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
		out.PracticeID, out.StaffID)
	if roles != 3 {
		t.Fatalf("roles = %d, want 3 (owner, admin, doula)", roles)
	}

	cookie := sessionCookie(resp)
	if cookie == nil || cookie.Value == token {
		t.Fatalf("cookie = %+v, want a new session", cookie)
	}
	// The session the request came with is gone, so one stands where two
	// would have, and it keeps the second-factor fact the first held.
	if got := authntest.CountFor(t, e.DB.App, strandedAccountUID); got != 1 {
		t.Fatalf("session rows = %d, want 1 -- the request's own session is replaced", got)
	}
	second := testdb.Scalar[bool](t, e.DB.Admin, `SELECT second_factor FROM sessions WHERE identity_uid = $1`, strandedAccountUID)
	if !second {
		t.Fatal("second_factor = false, want the replaced session's fact carried over")
	}
}

func TestStartPracticeHandler_KeepsASecondFactorAbsence(t *testing.T) {
	e := newStartPracticeEnv(t)
	token := authntest.SeedSessionWithSecondFactor(t, e.DB.App, strandedAccountUID, false)

	e.startCreated(t, token, "NY")

	second := testdb.Scalar[bool](t, e.DB.Admin, `SELECT second_factor FROM sessions WHERE identity_uid = $1`, strandedAccountUID)
	if second {
		t.Fatal("second_factor = true, want false -- a session that held none must not gain one")
	}
}

func TestStartPracticeHandler_ResumesAStaffRowWithNoMembership(t *testing.T) {
	e := newStartPracticeEnv(t)
	seeded := testdb.SeedStaff(t, e.DB, strandedAccountUID)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)

	if out := e.startCreated(t, token, "VT"); out.StaffID != seeded {
		t.Fatalf("staffId = %q, want the existing row %q", out.StaffID, seeded)
	}
}

func TestStartPracticeHandler_RefusesWhenThePracticesAreNotTheOnesShown(t *testing.T) {
	e := newStartPracticeEnv(t)
	testdb.SeedStaffAtNewPractice(t, e.DB, strandedAccountUID, []string{ownerRole}, employeeType)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)

	resp := e.start(t, token, staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "NY"})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusConflict)
	out := apierrtest.Decode(t, resp)
	if out.Code != apierr.CodeAlreadyInAPractice {
		t.Fatalf("code = %q, want %q", out.Code, apierr.CodeAlreadyInAPractice)
	}
	if out.Message != staffauth.MsgYouBelongToAPractice {
		t.Fatalf("message = %q, want %q", out.Message, staffauth.MsgYouBelongToAPractice)
	}
}

func TestStartPracticeHandler_RefusesNoSession(t *testing.T) {
	e := newStartPracticeEnv(t)

	resp := e.start(t, "", staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "NY"})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusUnauthorized)
}

func TestStartPracticeHandler_AccountLookupFailure(t *testing.T) {
	e := newStartPracticeEnv(t)
	token := authntest.SeedSession(t, e.DB.App, strandedAccountUID)
	e.Accounts.Err = errors.New("identity platform unreachable")

	resp := e.start(t, token, staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "NY"})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusInternalServerError)
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM staff WHERE identity_uid = $1`, strandedAccountUID); got != 0 {
		t.Fatalf("staff rows = %d, want 0 -- a refusal leaves nothing", got)
	}
}
