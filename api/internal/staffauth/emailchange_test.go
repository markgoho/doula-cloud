package staffauth_test

import (
	"errors"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// movedAddress is the address each change here asks for.
const movedAddress = "new@example.com"

const newAddress = `{"newEmail":"` + movedAddress + `"}`

// newEmailChanger is a Staff member whose Identity Platform account holds
// old@example.com, verified, with the fake account manager the test may
// break.
func newEmailChanger(t *testing.T) (*env, *authntest.FakeAccountManager) {
	t.Helper()
	accounts := authntest.NewFakeAccountManager()
	step := &authntest.Verifier{AuthTime: time.Now()}
	e := newEnv(t, withAccounts(accounts), withVerifier(step))
	step.UID = e.Staff.UID
	accounts.Seed(e.Staff.UID, "old@example.com", true)
	return e, accounts
}

var bearerFresh = reqtest.Header("Authorization", "Bearer "+freshToken)

// putEmail changes the address of the Staff member at the screen and
// requires want.
func (e *env) putEmail(body string, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.URL("/api/staff/email"), want, e.SignedIn, bearerFresh, reqtest.RawJSON([]byte(body)))
}

func TestChangeEmailHandler_MissingCookieUnauthorized(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.URL("/api/staff/email"), http.StatusUnauthorized, reqtest.Session(""), reqtest.RawJSON([]byte(newAddress)))
}

func TestChangeEmailHandler_RefusesAnUnreadableRequest(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{"a missing new address", `{"newEmail":""}`},
		{"an address in no known format", `{"newEmail":"new@example"}`},
		{"a body that is not JSON", notJSON},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e, _ := newEmailChanger(t)

			e.putEmail(tc.body, http.StatusBadRequest)
		})
	}
}

// TestChangeEmailHandler_Success proves the full chain: the Admin SDK
// address changes and its verified flag clears, staff.email is kept in
// step with it (#614), and the *old* address is queued for the outbox
// notice.
func TestChangeEmailHandler_Success(t *testing.T) {
	e, accounts := newEmailChanger(t)

	e.putEmail(`{"newEmail":"  New@Example.com  "}`, http.StatusNoContent)

	account, err := accounts.GetAccount(t.Context(), e.Staff.UID)
	if err != nil {
		t.Fatalf("GetAccount: %v", err)
	}
	if account.Email != movedAddress {
		t.Fatalf("account email = %q, want new@example.com", account.Email)
	}
	if account.EmailVerified {
		t.Fatal("EmailVerified = true, want false after an address change")
	}

	staffEmail := testdb.Scalar[string](t, e.DB.Admin, `SELECT email FROM staff WHERE identity_uid = $1`, e.Staff.UID)
	if staffEmail != movedAddress {
		t.Fatalf("staff.email = %q, want new@example.com", staffEmail)
	}

	var oldEmail, status string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT old_email, status FROM staff_email_change_outbox WHERE identity_uid = $1`, e.Staff.UID,
	).Scan(&oldEmail, &status); err != nil {
		t.Fatalf("query email change outbox row: %v", err)
	}
	if oldEmail != "old@example.com" || status != statusPending {
		t.Fatalf("old_email/status = %q/%q, want old@example.com/%s", oldEmail, status, statusPending)
	}

	pendingVerify := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM staff_token_mail_outbox WHERE identity_uid = $1 AND kind = 'email_verification' AND status = 'pending'`, e.Staff.UID)
	if pendingVerify != 1 {
		t.Fatalf("pending verification rows = %d, want 1", pendingVerify)
	}
}

// TestChangeEmailHandler_AdminSDKFailureReturns500 covers changeEmail's
// two Admin SDK calls on their own: the GetAccount read, and the SetEmail
// write that follows it.
func TestChangeEmailHandler_AdminSDKFailureReturns500(t *testing.T) {
	cases := []struct {
		name    string
		breakIt func(*authntest.FakeAccountManager)
	}{
		{"the account cannot be read", func(a *authntest.FakeAccountManager) { a.Err = errors.New("admin sdk unreachable") }},
		{"the new address is rejected", func(a *authntest.FakeAccountManager) {
			a.SetEmailErr = errors.New("admin sdk rejected the write")
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e, accounts := newEmailChanger(t)
			tc.breakIt(accounts)

			e.putEmail(newAddress, http.StatusInternalServerError)
		})
	}
}

func TestChangeEmailHandler_NoStaffRowNotFound(t *testing.T) {
	accounts := authntest.NewFakeAccountManager()
	e := newEnv(t, withAccounts(accounts))
	// An Identity Platform account exists (the session resolves) but no
	// staff row does.
	const uid = "change-email-no-staff-uid"
	accounts.Seed(uid, "old@example.com", true)

	reqtest.ExpectStatus(t, http.MethodPut, e.URL("/api/staff/email"), http.StatusNotFound,
		reqtest.Session(authntest.SeedSession(t, e.DB.App, uid)), reqtest.RawJSON([]byte(newAddress)))
}

// TestChangeEmailHandler_NeedsAFreshSignIn holds the step-up at the
// boundary: a signed-in browser alone cannot move the address (#1650).
func TestChangeEmailHandler_NeedsAFreshSignIn(t *testing.T) {
	e, accounts := newEmailChanger(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.URL("/api/staff/email"), http.StatusUnauthorized, e.SignedIn, reqtest.RawJSON([]byte(newAddress)))

	account, err := accounts.GetAccount(t.Context(), e.Staff.UID)
	if err != nil {
		t.Fatalf("GetAccount: %v", err)
	}
	if account.Email != "old@example.com" {
		t.Fatalf("account email = %q, want it unmoved", account.Email)
	}
}

func TestChangeEmailHandler_RefusesOnTheField(t *testing.T) {
	cases := []struct {
		name  string
		setup func(*env, *authntest.FakeAccountManager)
		want  int
		says  string
	}{
		{"an address another account has", func(_ *env, a *authntest.FakeAccountManager) {
			a.SetEmailErr = authn.ErrEmailInUse
		}, http.StatusConflict, staffauth.MsgNewEmailInUse},
		{"the current address", func(e *env, a *authntest.FakeAccountManager) {
			a.Seed(e.Staff.UID, movedAddress, true)
			e.Exec(`UPDATE staff SET email = 'new@example.com' WHERE id = $1`, e.Staff.ID)
		}, http.StatusBadRequest, staffauth.MsgNewEmailSame},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e, accounts := newEmailChanger(t)
			tc.setup(e, accounts)

			refusal := reqtest.Expect[apierr.APIError](t, http.MethodPut, e.URL("/api/staff/email"), tc.want, e.SignedIn, bearerFresh, reqtest.RawJSON([]byte(newAddress)))

			if got := refusal.Details["newEmail"]; got != tc.says {
				t.Fatalf("details = %v, want newEmail: %q", refusal.Details, tc.says)
			}
		})
	}
}

// TestChangeEmailHandler_FinishesAnEarlierTry covers the account that moved
// when the Postgres half did not.
func TestChangeEmailHandler_FinishesAnEarlierTry(t *testing.T) {
	e, accounts := newEmailChanger(t)
	accounts.Seed(e.Staff.UID, movedAddress, false)

	e.putEmail(newAddress, http.StatusNoContent)

	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT email FROM staff WHERE id = $1`, e.Staff.ID); got != movedAddress {
		t.Fatalf("staff.email = %q, want new@example.com", got)
	}
}

// TestChangeEmailHandler_RecordsTheChange is the audit answer to "when did
// this address change, from what, and who did it?", and what a login
// deletion leaves of it.
func TestChangeEmailHandler_RecordsTheChange(t *testing.T) {
	e, _ := newEmailChanger(t)
	e.Colleague(fixture.Owner())

	e.putEmail(newAddress, http.StatusNoContent)

	recorded := `SELECT count(*) FROM staff_email_events WHERE staff_id = $1 AND actor_staff_id = $1 AND `
	if n := testdb.Scalar[int](t, e.DB.Admin, recorded+`previous_email = 'old@example.com' AND email = 'new@example.com'`, e.Staff.ID); n != 1 {
		t.Fatalf("recorded changes = %d, want 1 with both addresses", n)
	}
	session := reqtest.Expect[staffauth.SessionResponse](t, http.MethodGet, e.URL("/api/staff/session"), http.StatusOK, e.SignedIn)
	if session.EmailChangedAt == nil {
		t.Fatal("emailChangedAt is absent, want when the address changed")
	}

	e.erase()

	if n := testdb.Scalar[int](t, e.DB.Admin, recorded+`previous_email IS NULL AND email IS NULL`, e.Staff.ID); n != 1 {
		t.Fatalf("redacted changes = %d, want 1 that keeps who and when", n)
	}
}
