package staffauth_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	signupPractice = "Signup Practice"
	anaAddress     = "ana@example.com"
	anaMixedCase   = "Ana@Example.com"
)

// newGatedServer mounts signup on one verified identity, so a test can
// refuse a signup, let the address in, and retry on the same identity
// against one database.
func newGatedServer(t *testing.T, db *testdb.DB, uid, email string) *httptest.Server {
	t.Helper()
	return serveStaffauth(db, authntest.Verifier{UID: uid, Email: email}, authntest.NewFakeAccountManager())
}

func gatedSignup(t *testing.T, srv *httptest.Server) *http.Response {
	t.Helper()
	return postSignup(t, srv, "tok", staffauth.SignupRequest{
		WorkState: "NY", PracticeName: signupPractice, FirstName: "Ana", LastName: placeholderLastName,
	})
}

func assertSignupRefusal(t *testing.T, db *testdb.DB, resp *http.Response) {
	t.Helper()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", resp.StatusCode)
	}
	out := apierrtest.Decode(t, resp)
	if out.Code != apierr.CodeSignupNotOpen {
		t.Fatalf("code = %q, want %q", out.Code, apierr.CodeSignupNotOpen)
	}
	if out.Message != staffauth.MsgSignupNotOpen {
		t.Fatalf("message = %q, want %q", out.Message, staffauth.MsgSignupNotOpen)
	}
	if c := sessionCookie(resp); c != nil {
		t.Fatalf("cookie set on refused signup: %+v", c)
	}
	for _, query := range []string{
		`SELECT count(*) FROM practices`,
		`SELECT count(*) FROM staff`,
		`SELECT count(*) FROM practice_memberships`,
		`SELECT count(*) FROM credit_ledger`,
	} {
		if n := countRows(t, db, query); n != 0 {
			t.Fatalf("%s = %d, want 0 -- a refused signup writes nothing", query, n)
		}
	}
}

func assertSignedUpWithWelcomeCredits(t *testing.T, db *testdb.DB, resp *http.Response) {
	t.Helper()
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("status = %d, want 201", resp.StatusCode)
	}
	out := reqtest.Decode[staffauth.SignupResponse](t, resp)
	credits := countRows(t, db,
		`SELECT COALESCE(sum(quantity), 0) FROM credit_ledger WHERE practice_id = $1 AND origin = 'signup_bonus'`, out.PracticeID)
	if credits != 3 {
		t.Fatalf("signup bonus = %d, want 3", credits)
	}
	if n := countRows(t, db, `SELECT count(*) FROM practice_memberships WHERE practice_id = $1`, out.PracticeID); n != 1 {
		t.Fatalf("memberships = %d, want 1", n)
	}
}

func TestSignupGate_RefusesAnAddressNotOnTheAllowlist(t *testing.T) {
	db := testdb.New(t)
	testdb.CloseSignupGate(t, db)
	srv := newGatedServer(t, db, "stranger-uid", "stranger@example.com")
	defer srv.Close()

	resp := gatedSignup(t, srv)
	defer resp.Body.Close()
	assertSignupRefusal(t, db, resp)
}

// The empty-address refusal still comes first: an identity with no
// address has nothing the allowlist could hold.
func TestSignupGate_NoAddressIsRefusedBeforeTheAllowlist(t *testing.T) {
	db := testdb.New(t)
	testdb.CloseSignupGate(t, db)
	srv := newGatedServer(t, db, "addressless-signup-uid", "")
	defer srv.Close()

	resp := gatedSignup(t, srv)
	defer resp.Body.Close()
	out := apierrtest.Decode(t, resp)
	if out.Message != staffauth.MsgNoAddressToCreateAPractice {
		t.Fatalf("message = %q, want %q", out.Message, staffauth.MsgNoAddressToCreateAPractice)
	}
}

func TestSignupGate_AllowsAnAddressOnTheAllowlist(t *testing.T) {
	db := testdb.New(t)
	testdb.CloseSignupGate(t, db)
	srv := newGatedServer(t, db, "ana-uid", anaAddress)
	defer srv.Close()

	testdb.SeedSignupAddress(t, db, anaAddress)
	resp := gatedSignup(t, srv)
	defer resp.Body.Close()
	assertSignedUpWithWelcomeCredits(t, db, resp)
}

// The match is case-insensitive in both directions: the stored address
// and the token's address each go through NormalizeAddress.
func TestSignupGate_MatchIgnoresCase(t *testing.T) {
	for name, tc := range map[string]struct{ added, signsUp string }{
		"added mixed, signs up lower": {anaMixedCase, anaAddress},
		"added lower, signs up mixed": {anaAddress, anaMixedCase},
	} {
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			testdb.CloseSignupGate(t, db)
			srv := newGatedServer(t, db, "ana-case-uid", tc.signsUp)
			defer srv.Close()

			testdb.SeedSignupAddress(t, db, tc.added)
			resp := gatedSignup(t, srv)
			defer resp.Body.Close()
			assertSignedUpWithWelcomeCredits(t, db, resp)
		})
	}
}

// A refused person keeps the Identity Platform account the screen made
// before calling the BFF. Once the founder adds the address, the same
// identity signing up again goes through.
func TestSignupGate_RefusedIdentityRetriesAfterTheAddressIsAdded(t *testing.T) {
	db := testdb.New(t)
	testdb.CloseSignupGate(t, db)
	srv := newGatedServer(t, db, "ana-retry-uid", anaAddress)
	defer srv.Close()

	refused := gatedSignup(t, srv)
	defer refused.Body.Close()
	assertSignupRefusal(t, db, refused)

	testdb.SeedSignupAddress(t, db, anaAddress)
	retried := gatedSignup(t, srv)
	defer retried.Body.Close()
	assertSignedUpWithWelcomeCredits(t, db, retried)
}

// An Owner already chose the invitee, so acceptance never asks the
// allowlist.
func TestSignupGate_InvitationAcceptanceIsNotGated(t *testing.T) {
	db := testdb.New(t)
	ownerID, practiceID := seedOwnerMembership(t, db, "signup-owner")
	testdb.CloseSignupGate(t, db)
	_, token := seedInvitationWithToken(t, db, practiceID, ownerID, "invitee@example.com", "{doula}", contractorType, time.Now().Add(time.Hour))

	srv := newAcceptServer(t, db, "invitee-uid", "invitee@example.com")
	defer srv.Close()

	resp := postAccept(t, srv, staffauth.AcceptInviteRequest{WorkState: "NY", InviteToken: token, FirstName: leaFirstName, LastName: placeholderLastName})
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
}

func signedUpForTesting(t *testing.T, db *testdb.DB, resp *http.Response) bool {
	t.Helper()
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("status = %d, want 201", resp.StatusCode)
	}
	out := reqtest.Decode[staffauth.SignupResponse](t, resp)
	return countRows(t, db, `SELECT count(*) FROM practices WHERE id = $1 AND for_testing`, out.PracticeID) == 1
}

func TestSignupGate_AnAddressLetInForTestingMakesAPracticeForTesting(t *testing.T) {
	for name, gateOpen := range map[string]bool{"gate closed": false, "gate open": true} {
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			if !gateOpen {
				testdb.CloseSignupGate(t, db)
			}
			testdb.SeedSignupAddress(t, db, anaAddress)
			if _, err := db.Admin.ExecContext(t.Context(), `UPDATE signup_allowlist SET for_testing = true WHERE address = $1`, anaAddress); err != nil {
				t.Fatalf("mark address for testing: %v", err)
			}
			srv := newGatedServer(t, db, "ana-uid", anaMixedCase)
			defer srv.Close()

			resp := gatedSignup(t, srv)
			defer resp.Body.Close()
			if !signedUpForTesting(t, db, resp) {
				t.Error("the Practice is not for testing")
			}
		})
	}
}

func TestSignupGate_AnAddressLetInPlainlyMakesAPracticeNotForTesting(t *testing.T) {
	db := testdb.New(t)
	testdb.CloseSignupGate(t, db)
	testdb.SeedSignupAddress(t, db, anaAddress)
	srv := newGatedServer(t, db, "ana-uid", anaAddress)
	defer srv.Close()

	resp := gatedSignup(t, srv)
	defer resp.Body.Close()
	if signedUpForTesting(t, db, resp) {
		t.Error("the Practice is for testing")
	}
}

func TestLooksLikeAddress_IsAnAtWithSomethingEitherSide(t *testing.T) {
	for address, want := range map[string]bool{
		anaAddress:        true,
		"a@b":             true,
		"":                false,
		"ana.example.com": false,
		"ana@":            false,
		"@example.com":    false,
	} {
		if got := staffauth.LooksLikeAddress(address); got != want {
			t.Errorf("LooksLikeAddress(%q) = %v, want %v", address, got, want)
		}
	}
}
