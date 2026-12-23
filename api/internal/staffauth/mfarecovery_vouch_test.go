package staffauth_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const vouchOwnerUID = "owner-vouching"

// newVouchEnv is an Owner at the screen whose Bearer token verifies as
// her, signed in a moment ago -- the fresh re-authentication a vouch asks
// for. A test that is about the token passes its own Verifier.
func newVouchEnv(t *testing.T, staff []fixture.StaffOption, verifier authntest.Verifier) *env {
	t.Helper()
	return newEnv(t, signedInAs(append(staff, fixture.StaffUID(vouchOwnerUID))...), withVerifier(verifier))
}

func freshOwner() authntest.Verifier {
	return authntest.Verifier{UID: vouchOwnerUID, AuthTime: time.Now()}
}

// vouch asks for staffID's recovery vouched for by the Staff member at the
// screen and requires want. bearer is the fresh ID token, confirm the
// X-Confirmed backstop.
func (e *env) vouch(staffID, bearer string, confirm bool, want int) {
	e.T.Helper()
	url := e.PracticeURL("/staff/" + staffID + "/mfa-recovery/vouch")
	reqtest.ExpectStatus(e.T, http.MethodPost, url, want, e.SignedIn,
		reqtest.HeaderIf(bearer != "", "Authorization", "Bearer "+bearer), reqtest.HeaderIf(confirm, "X-Confirmed", "true"))
}

// TestVouchHandler_Refuses covers each way a vouch is turned away: no
// Bearer token, one that does not verify, one whose sign-in is stale, one
// that verifies but names a different identity (stolen or misdirected,
// either way not this Owner's own fresh sign-in), no confirmation, a
// non-Owner, a staff id that is not a uuid, a Membership nobody holds, and
// a Staff member of another Practice. None of them issues a code or writes
// to the Practice's activity.
func TestVouchHandler_Refuses(t *testing.T) {
	cases := []struct {
		name     string
		verifier authntest.Verifier
		doula    bool
		bearer   string
		confirm  bool
		// target returns the staff id the request names.
		target func(e *env, colleague fixture.StaffRecord) string
		want   int
	}{
		{name: "no Bearer token", verifier: freshOwner(), confirm: true, want: http.StatusUnauthorized},
		{name: "a Bearer token that does not verify", verifier: authntest.Verifier{Err: errBadToken}, bearer: "rejected-token", confirm: true, want: http.StatusUnauthorized},
		{name: "a stale sign-in", verifier: authntest.Verifier{UID: vouchOwnerUID, AuthTime: time.Now().Add(-time.Hour)}, bearer: freshToken, confirm: true, want: http.StatusUnauthorized},
		{name: "a token for someone else", verifier: authntest.Verifier{UID: "someone-else", AuthTime: time.Now()}, bearer: "someone-elses-token", confirm: true, want: http.StatusUnauthorized},
		{name: "no confirmation", verifier: freshOwner(), bearer: freshToken, want: http.StatusBadRequest},
		{name: "a non-Owner", verifier: freshOwner(), doula: true, bearer: freshToken, confirm: true, want: http.StatusForbidden,
			target: func(e *env, _ fixture.StaffRecord) string { return e.Staff.ID }},
		{name: "a staff id that is not a uuid", verifier: freshOwner(), bearer: freshToken, confirm: true, want: http.StatusBadRequest,
			target: func(*env, fixture.StaffRecord) string { return notAUUID }},
		{name: "a Membership nobody holds", verifier: freshOwner(), bearer: freshToken, confirm: true, want: http.StatusNotFound,
			target: func(*env, fixture.StaffRecord) string { return emptyUUID }},
		{name: "a Staff member of another Practice", verifier: freshOwner(), bearer: freshToken, confirm: true, want: http.StatusNotFound,
			target: func(e *env, _ fixture.StaffRecord) string {
				return fixture.Staff(e.T, e.DB, fixture.Practice(e.T, e.DB)).ID
			}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			role := fixture.Owner()
			if tc.doula {
				role = fixture.Doula()
			}
			e := newVouchEnv(t, []fixture.StaffOption{role}, tc.verifier)
			colleague := e.enrolledColleague()
			staffID := colleague.ID
			if tc.target != nil {
				staffID = tc.target(e, colleague)
			}

			e.vouch(staffID, tc.bearer, tc.confirm, tc.want)
			e.requireNothingIssued()
		})
	}
}

// enrolledColleague is a Staff member who set up a second factor. One who has
// lost the phone looks the same: Identity Platform still holds the enrollment.
func (e *env) enrolledColleague() fixture.StaffRecord {
	e.T.Helper()
	colleague := e.Colleague()
	e.accounts.Seed(colleague.UID, "colleague@example.test", true)
	e.accounts.EnrollTOTP(colleague.UID)
	return colleague
}

// vouchUnderKey sends one vouch for staffID under a fixed Idempotency-Key and
// returns the refusal it requires.
func (e *env) vouchUnderKey(staffID string, want int) apierr.APIError {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.PracticeURL("/staff/"+staffID+"/mfa-recovery/vouch"), want, e.SignedIn, confirmed,
		reqtest.Header("Authorization", "Bearer "+freshToken), reqtest.Header("Idempotency-Key", "vouch-key"))
}

func TestVouchHandler_RefusesAMemberWithNoSecondFactor(t *testing.T) {
	e := newVouchEnv(t, []fixture.StaffOption{fixture.Owner()}, freshOwner())
	target := e.Colleague()
	e.accounts.Seed(target.UID, "colleague@example.test", true)

	for range 2 {
		got := e.vouchUnderKey(target.ID, http.StatusConflict)
		if got.Code != apierr.CodeFailedPrecondition || !strings.Contains(got.Message, "nothing to recover") {
			t.Fatalf("refusal = %+v, want FAILED_PRECONDITION saying there is nothing to recover", got)
		}
	}
	e.requireNothingIssued()
}

func TestVouchHandler_FailedCheckIssuesNothingAndCanBeRetried(t *testing.T) {
	e := newVouchEnv(t, []fixture.StaffOption{fixture.Owner()}, freshOwner())
	target := e.enrolledColleague()

	e.accounts.Err = errors.New("identity platform unreachable")
	got := e.vouchUnderKey(target.ID, http.StatusBadGateway)
	if !strings.Contains(got.Message, "Try again") {
		t.Fatalf("message = %q, want it to say to try again", got.Message)
	}
	e.requireNothingIssued()

	e.accounts.Err = nil
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/staff/"+target.ID+"/mfa-recovery/vouch"), http.StatusNoContent, e.SignedIn, confirmed,
		reqtest.Header("Authorization", "Bearer "+freshToken), reqtest.Header("Idempotency-Key", "vouch-key"))
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM auth_tokens WHERE identity_uid = $1`, target.UID); n != 1 {
		t.Fatalf("codes after the retry = %d, want 1", n)
	}
}

func TestGetMFARecoveryHandler(t *testing.T) {
	path := func(e *env, staffID string) string { return e.PracticeURL("/staff/" + staffID + "/mfa-recovery") }
	e := newEnv(t, signedInAs(fixture.Owner()))
	enrolled, without := e.enrolledColleague(), e.Colleague()

	for staffID, want := range map[string]bool{enrolled.ID: true, without.ID: false} {
		if got := reqtest.Expect[staffauth.MFARecoveryResponse](t, http.MethodGet, path(e, staffID), http.StatusOK, e.SignedIn); got.HasSecondFactor != want {
			t.Errorf("hasSecondFactor = %v, want %v", got.HasSecondFactor, want)
		}
	}

	elsewhere := fixture.Staff(t, e.DB, fixture.Practice(t, e.DB))
	reqtest.ExpectStatus(t, http.MethodGet, path(e, elsewhere.ID), http.StatusNotFound, e.SignedIn)

	e.accounts.Err = errors.New("identity platform unreachable")
	reqtest.ExpectStatus(t, http.MethodGet, path(e, enrolled.ID), http.StatusBadGateway, e.SignedIn)

	admin := newEnv(t, signedInAs(fixture.Admin()))
	reqtest.ExpectStatus(t, http.MethodGet, path(admin, admin.Colleague().ID), http.StatusForbidden, admin.SignedIn)
}

// requireNothingIssued fails unless a refused vouch left no code, no record
// of a vouch, no mail and no activity row.
func (e *env) requireNothingIssued() {
	e.T.Helper()
	for _, table := range []string{"auth_tokens", "staff_mfa_recovery_vouches", "staff_mfa_recovery_outbox", "activity"} {
		if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM `+table); n != 0 {
			e.T.Errorf("%s holds %d rows after a refused vouch, want 0", table, n)
		}
	}
}

// TestVouchHandler_RefusesTheOwnersOwnAccount is #4168: an Owner cannot
// vouch for herself, however the path spells her id, and a retry under the
// same Idempotency-Key is refused again.
func TestVouchHandler_RefusesTheOwnersOwnAccount(t *testing.T) {
	for name, spell := range map[string]func(string) string{
		"as the session spells it": func(id string) string { return id },
		"in upper case":            strings.ToUpper,
		"without hyphens":          func(id string) string { return strings.ReplaceAll(id, "-", "") },
	} {
		t.Run(name, func(t *testing.T) {
			e := newVouchEnv(t, []fixture.StaffOption{fixture.Owner()}, freshOwner())
			e.Colleague(fixture.Owner())
			url := e.PracticeURL("/staff/" + spell(e.Staff.ID) + "/mfa-recovery/vouch")

			for range 2 {
				got := reqtest.Expect[apierr.APIError](t, http.MethodPost, url, http.StatusBadRequest, e.SignedIn, confirmed,
					reqtest.Header("Authorization", "Bearer "+freshToken), reqtest.Header("Idempotency-Key", "vouch-for-self"))
				if got.Code != apierr.CodeInvalidArgument || !strings.Contains(got.Message, "your own account") {
					t.Fatalf("refusal = %+v, want INVALID_ARGUMENT about the Owner's own account", got)
				}
			}
			e.requireNothingIssued()
		})
	}
}

// TestVouchHandler_Success is #605's whole mechanism: a fresh 24-hour
// issued code, minted for the target's identity, recorded against the
// vouching Owner, and queued to the Owner's own address -- never the
// target's.
func TestVouchHandler_Success(t *testing.T) {
	e := newVouchEnv(t, []fixture.StaffOption{fixture.Owner()}, freshOwner())
	target := e.enrolledColleague()

	e.vouch(target.ID, freshToken, true, http.StatusNoContent)

	var tokenHash, purpose string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT token_hash, purpose::text FROM auth_tokens WHERE identity_uid = $1 AND used_at IS NULL`, target.UID,
	).Scan(&tokenHash, &purpose); err != nil {
		t.Fatalf("query auth_tokens: %v", err)
	}
	if purpose != "staff_mfa_recovery" {
		t.Fatalf("purpose = %q, want staff_mfa_recovery", purpose)
	}

	var voucheeStaffID, voucherStaffID string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT staff_id, owner_staff_id FROM staff_mfa_recovery_vouches WHERE token_hash = $1`, tokenHash,
	).Scan(&voucheeStaffID, &voucherStaffID); err != nil {
		t.Fatalf("query staff_mfa_recovery_vouches: %v", err)
	}
	if voucheeStaffID != target.ID || voucherStaffID != e.Staff.ID {
		t.Fatalf("vouches row = (%q, %q), want (%q, %q)", voucheeStaffID, voucherStaffID, target.ID, e.Staff.ID)
	}

	recipientUID := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT recipient_identity_uid FROM staff_mfa_recovery_outbox WHERE subject_staff_id = $1`, target.ID)
	if recipientUID != vouchOwnerUID {
		t.Fatalf("recipient_identity_uid = %q, want the owner's own identity %q, never the target's", recipientUID, vouchOwnerUID)
	}
}
