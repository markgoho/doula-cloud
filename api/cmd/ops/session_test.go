package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/testdb"
)

// fakeVerifier answers for the tokens it was given, and refuses every
// other token the way the tenant client refuses a Staff token.
type fakeVerifier map[string]Identity

func (f fakeVerifier) Verify(_ context.Context, idToken string) (Identity, error) {
	identity, ok := f[idToken]
	if !ok {
		return Identity{}, errors.New("not a token of the operator tenant")
	}
	return identity, nil
}

const (
	opName   = "Mark Goho"
	opEmail  = "mark@doula.cloud"
	opUID    = "op-uid-1"
	opUID2   = "op-uid-2"
	opEmail2 = "second@doula.cloud"
)

var (
	testOrigin = "http://localhost:7173"
	opsStart   = time.Date(2026, 11, 2, 9, 0, 0, 0, time.UTC)
	justNow    = time.Now() //nolint:forbidigo // #773: an Identity Platform auth_time is real wall time, as staffauth/reauth.go says
	tokens     = fakeVerifier{
		"totp-token":  {UID: opUID, Email: opEmail, Name: opName, SecondFactor: factorTOTP},
		"phone-token": {UID: opUID, Email: opEmail, Name: opName, SecondFactor: "phone"},
		"bare-token":  {UID: opUID, Email: opEmail, Name: opName},
		"other-token": {UID: opUID2, Email: opEmail2, SecondFactor: factorTOTP},
		// A step-up's tokens: a sign-in just now, its auth_time real wall
		// time as Identity Platform's is.
		"fresh-totp-token":  {UID: opUID, Email: opEmail, Name: opName, SecondFactor: factorTOTP, AuthTime: justNow},
		"fresh-phone-token": {UID: opUID, Email: opEmail, Name: opName, SecondFactor: "phone", AuthTime: justNow},
		"fresh-bare-token":  {UID: opUID, Email: opEmail, Name: opName, AuthTime: justNow},
		"fresh-other-token": {UID: opUID2, Email: opEmail2, SecondFactor: factorTOTP, AuthTime: justNow},
	}
)

// opsStack is doula-ops's router against a fresh database as ops_runtime,
// with a clock the test moves.
type opsStack struct {
	t       *testing.T
	db      *testdb.DB
	handler http.Handler
	now     time.Time
}

// newOpsDB is a fresh database with the operators list the founder would have
// seeded: ops_runtime cannot add a login, so a test lists it first (#2610).
func newOpsDB(t *testing.T) *testdb.DB {
	t.Helper()
	db := testdb.New(t)
	for uid, email := range map[string]string{opUID: opEmail, opUID2: opEmail2} {
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO operators (identity_uid, name, email) VALUES ($1, $2, $3)`, uid, opName, email); err != nil {
			t.Fatalf("seed operator %s: %v", uid, err)
		}
	}
	return db
}

// stackWith serves deps over a fresh stack's database, clock, verifier and
// origin, so a test names only the dependencies its route needs.
func stackWith(t *testing.T, deps Deps) *opsStack {
	t.Helper()
	s := &opsStack{t: t, db: newOpsDB(t), now: opsStart}
	deps.DB = s.db.Ops
	deps.Now = func() time.Time { return s.now }
	deps.Verifier = tokens
	deps.Origins = []string{testOrigin}
	s.handler, _ = routes(deps)
	return s
}

func newOpsStack(t *testing.T, acceptEmulatorFactor bool) *opsStack {
	t.Helper()
	return stackWith(t, Deps{AcceptEmulatorFactor: acceptEmulatorFactor, FeedbackRepo: testFeedbackRepo})
}

// postKeyed POSTs body to path, carrying key as the Idempotency-Key when
// there is one.
func (s *opsStack) postKeyed(path, cookie, key string, body any) *httptest.ResponseRecorder {
	s.t.Helper()
	header := http.Header{}
	if key != "" {
		header.Set(headerIdempotencyKey, key)
	}
	return s.send(http.MethodPost, path, cookie, header, body)
}

// operatorAct is a row of operator_acts, the record of what an operator did.
type operatorAct struct {
	ID          string
	SubjectKind string
	SubjectID   string
	Details     string
	StepUpAt    *time.Time
	CreatedAt   time.Time
}

// wantAct is what an operator act must say. An empty subject means the act
// names none; a zero steppedUp means it was taken without a step-up; an
// empty details is left unchecked.
type wantAct struct {
	subjectKind, subjectID string
	steppedUp, at          time.Time
	details                string
}

// requireAct reads the act the signed-in operator took under action, fails
// the test unless it says want, and returns it for the rows it keys.
func (s *opsStack) requireAct(action string, want wantAct) operatorAct {
	s.t.Helper()
	var a operatorAct
	if err := s.db.Admin.QueryRowContext(s.t.Context(),
		`SELECT a.id, coalesce(a.subject_kind, ''), coalesce(a.subject_id::text, ''), a.details::text, a.step_up_at, a.created_at
		   FROM operator_acts a JOIN operators o ON o.id = a.operator_id
		  WHERE o.identity_uid = $1 AND a.action = $2`, opUID, action,
	).Scan(&a.ID, &a.SubjectKind, &a.SubjectID, &a.Details, &a.StepUpAt, &a.CreatedAt); err != nil {
		s.t.Fatalf("read the %s act: %v", action, err)
	}
	steppedUp := a.StepUpAt != nil && a.StepUpAt.Equal(want.steppedUp)
	if want.steppedUp.IsZero() {
		steppedUp = a.StepUpAt == nil
	}
	if a.SubjectKind != want.subjectKind || a.SubjectID != want.subjectID || !steppedUp || !a.CreatedAt.Equal(want.at) {
		s.t.Errorf("act = (%s/%s, step_up_at %v, created_at %s), want (%s/%s, stepped up at %v, taken at %s)",
			a.SubjectKind, a.SubjectID, a.StepUpAt, a.CreatedAt, want.subjectKind, want.subjectID, want.steppedUp, want.at)
	}
	if want.details != "" && a.Details != want.details {
		s.t.Errorf("act details = %s\nwant %s", a.Details, want.details)
	}
	return a
}

// call sends method to /api/session, the route every test here drives.
func (s *opsStack) call(method string, header http.Header) *httptest.ResponseRecorder {
	s.t.Helper()
	r := httptest.NewRequestWithContext(s.t.Context(), method, "/api/session", nil)
	maps.Copy(r.Header, header)
	w := httptest.NewRecorder()
	s.handler.ServeHTTP(w, r)
	return w
}

func (s *opsStack) signIn(token string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.call(http.MethodPost, http.Header{"Authorization": {"Bearer " + token}})
}

func (s *opsStack) signedInCookie() string {
	s.t.Helper()
	w := s.signIn("totp-token")
	if w.Code != http.StatusOK {
		s.t.Fatalf("sign in = %d, want 200; body %s", w.Code, w.Body)
	}
	for _, c := range w.Result().Cookies() {
		if c.Name == authn.SessionCookieName {
			return c.Value
		}
	}
	s.t.Fatalf("sign in set no %s cookie", authn.SessionCookieName)
	return ""
}

func withCookie(token string) http.Header {
	return http.Header{"Cookie": {authn.SessionCookieName + "=" + token}}
}

func (s *opsStack) count(query string, args ...any) int {
	s.t.Helper()
	var n int
	if err := s.db.Admin.QueryRowContext(s.t.Context(), query, args...).Scan(&n); err != nil {
		s.t.Fatalf("count %q: %v", query, err)
	}
	return n
}

func decodeError(t *testing.T, w *httptest.ResponseRecorder) apierr.APIError {
	t.Helper()
	var body apierr.APIError
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("body %s is not the API error structure: %v", w.Body, err)
	}
	return body
}

func TestSignIn_AnAuthenticatorAppSignInMintsASessionAndRecordsTheOperatorAndTheAct(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.signIn("totp-token")

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	var cookie *http.Cookie
	for _, c := range w.Result().Cookies() {
		if c.Name == authn.SessionCookieName {
			cookie = c
		}
	}
	if cookie == nil || !cookie.HttpOnly || !cookie.Secure || cookie.MaxAge != int(absoluteLimit.Seconds()) {
		t.Fatalf("cookie = %+v, want an HttpOnly Secure %s lasting the absolute limit", cookie, authn.SessionCookieName)
	}
	var name, email string
	if err := s.db.Admin.QueryRowContext(t.Context(),
		`SELECT name, email FROM operators WHERE identity_uid = 'op-uid-1'`).Scan(&name, &email); err != nil {
		t.Fatalf("read operator: %v", err)
	}
	if name != "Mark Goho" || email != opEmail {
		t.Errorf("operator = %q %q, want Mark Goho mark@doula.cloud", name, email)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts a JOIN operators o ON o.id = a.operator_id
		WHERE o.identity_uid = 'op-uid-1' AND a.action = 'sign_in' AND a.created_at = $1`, opsStart); n != 1 {
		t.Errorf("sign_in acts at the sign-in instant = %d, want 1", n)
	}
}

func TestSignIn_ASecondSignInKeepsTheListedNameAndEmail(t *testing.T) {
	s := newOpsStack(t, false)
	s.signIn("totp-token")
	s.now = s.now.Add(time.Minute)

	w := s.signIn("totp-token")

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
	if n := s.count(`SELECT count(*) FROM operators`); n != 2 {
		t.Errorf("operators = %d, want the 2 listed", n)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'sign_in'`); n != 2 {
		t.Errorf("sign_in acts = %d, want 2", n)
	}
}

func TestSignIn_RefusesALoginNotOnTheOperatorsListAndInsertsNothing(t *testing.T) {
	s := newOpsStack(t, false)
	tokens["unlisted-token"] = Identity{UID: "op-uid-unlisted", Email: "stranger@example.com", Name: "Stranger", SecondFactor: factorTOTP}
	t.Cleanup(func() { delete(tokens, "unlisted-token") })

	w := s.signIn("unlisted-token")

	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403; body %s", w.Code, w.Body)
	}
	if body := decodeError(t, w); body.Code != apierr.CodeForbidden || body.Message != msgNotOnTheList {
		t.Errorf("error = %s %q, want %s %q", body.Code, body.Message, apierr.CodeForbidden, msgNotOnTheList)
	}
	for _, c := range w.Result().Cookies() {
		if c.Name == authn.SessionCookieName && c.Value != "" {
			t.Errorf("a session cookie was set for an unlisted login")
		}
	}
	if n := s.count(`SELECT count(*) FROM operators WHERE identity_uid = 'op-uid-unlisted'`); n != 0 {
		t.Errorf("operators rows for the unlisted login = %d, want 0", n)
	}
	if n := s.count(`SELECT count(*) FROM operator_sessions`); n != 0 {
		t.Errorf("sessions = %d, want 0", n)
	}
}

func TestSignIn_RefusesAStaffToken(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.signIn("a-staff-token")

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
	if body := decodeError(t, w); body.Code != apierr.CodeUnauthorized {
		t.Errorf("code = %s, want %s", body.Code, apierr.CodeUnauthorized)
	}
	if n := s.count(`SELECT count(*) FROM operator_sessions`); n != 0 {
		t.Errorf("sessions = %d, want 0", n)
	}
}

func TestSignIn_RefusesARequestWithNoToken(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.call(http.MethodPost, nil)

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
}

func TestSignIn_RefusesALoginWithNoSecondFactorAndSendsItToEnroll(t *testing.T) {
	s := newOpsStack(t, true)

	w := s.signIn("bare-token")

	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
	if body := decodeError(t, w); body.Code != apierr.CodeMFARequired {
		t.Errorf("code = %s, want %s", body.Code, apierr.CodeMFARequired)
	}
	if n := s.count(`SELECT count(*) FROM operator_sessions`); n != 0 {
		t.Errorf("sessions = %d, want 0", n)
	}
}

func TestSignIn_RefusesTheEmulatorFactorWithoutTheEmulator(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.signIn("phone-token")

	if w.Code != http.StatusForbidden || decodeError(t, w).Code != apierr.CodeMFARequired {
		t.Fatalf("status = %d body %s, want 403 MFA_REQUIRED", w.Code, w.Body)
	}
}

func TestSignIn_AcceptsTheEmulatorFactorWithTheEmulator(t *testing.T) {
	s := newOpsStack(t, true)

	if w := s.signIn("phone-token"); w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
}

func TestSignIn_RefusesACrossSiteOrigin(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.call(http.MethodPost, http.Header{
		"Authorization": {"Bearer totp-token"},
		"Origin":        {"https://evil.example"},
	})

	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
}

func TestSession_NamesTheSignedInOperator(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	w := s.call(http.MethodGet, withCookie(cookie))

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if got := strings.TrimSpace(w.Body.String()); got != `{"name":"Mark Goho","email":"mark@doula.cloud","hasPasskey":false}` {
		t.Errorf("body = %s", got)
	}
}

func TestSession_RefusesNoCookie(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.call(http.MethodGet, nil)

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
}

func TestSession_RefusesAnUnknownCookie(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.call(http.MethodGet, withCookie("not-a-session"))

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
}

func TestSession_EndsAfterAnHourIdle(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	s.now = opsStart.Add(idleLimit)
	w := s.call(http.MethodGet, withCookie(cookie))

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("after an hour idle: status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
}

func TestSession_UseKeepsItAlivePastAnHour(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	for elapsed := 50 * time.Minute; elapsed <= 2*time.Hour+30*time.Minute; elapsed += 50 * time.Minute {
		s.now = opsStart.Add(elapsed)
		if w := s.call(http.MethodGet, withCookie(cookie)); w.Code != http.StatusOK {
			t.Fatalf("used at %s: status = %d, want 200", elapsed, w.Code)
		}
	}
}

func TestSession_EndsAfterEightHoursWhateverItsUse(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	for elapsed := 50 * time.Minute; elapsed < absoluteLimit; elapsed += 50 * time.Minute {
		s.now = opsStart.Add(elapsed)
		if w := s.call(http.MethodGet, withCookie(cookie)); w.Code != http.StatusOK {
			t.Fatalf("used at %s: status = %d, want 200", elapsed, w.Code)
		}
	}
	s.now = opsStart.Add(absoluteLimit)
	w := s.call(http.MethodGet, withCookie(cookie))

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("at eight hours: status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
}

func TestSignOut_EndsTheSessionAndRecordsTheAct(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.now = opsStart.Add(10 * time.Minute)

	w := s.call(http.MethodDelete, withCookie(cookie))

	if w.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204; body %s", w.Code, w.Body)
	}
	cleared := false
	for _, c := range w.Result().Cookies() {
		cleared = cleared || (c.Name == authn.SessionCookieName && c.MaxAge < 0)
	}
	if !cleared {
		t.Error("sign out did not clear the cookie")
	}
	if n := s.count(`SELECT count(*) FROM operator_acts a JOIN operators o ON o.id = a.operator_id
		WHERE o.identity_uid = 'op-uid-1' AND a.action = 'sign_out' AND a.created_at = $1`, s.now); n != 1 {
		t.Errorf("sign_out acts at the sign-out instant = %d, want 1", n)
	}
	if w := s.call(http.MethodGet, withCookie(cookie)); w.Code != http.StatusUnauthorized {
		t.Errorf("session after sign out = %d, want 401", w.Code)
	}
}

func TestSignOut_RefusesAnExpiredSession(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.now = opsStart.Add(absoluteLimit)

	w := s.call(http.MethodDelete, withCookie(cookie))

	if w.Code != http.StatusUnauthorized || decodeError(t, w).Code != apierr.CodeUnauthorized {
		t.Fatalf("status = %d body %s, want 401 UNAUTHORIZED", w.Code, w.Body)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'sign_out'`); n != 0 {
		t.Errorf("sign_out acts = %d, want 0", n)
	}
}

func TestNoSignupRoute(t *testing.T) {
	_, mounted := routes(Deps{})
	for _, route := range mounted {
		lower := strings.ToLower(route)
		if strings.HasSuffix(lower, "/signup") || strings.Contains(lower, "/signup/") || strings.Contains(route, "accounts") {
			t.Errorf("doula-ops mounts %s; operator logins are made by hand (ADR-0062)", route)
		}
	}
}
