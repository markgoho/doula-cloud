package staffauth_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/authtoken"
	"doula-cloud/api/internal/mfarecoverymail"
	"doula-cloud/api/internal/testdb"
)

func newSpendServer(accounts authn.AccountManager, db *testdb.DB) *httptest.Server {
	return serveStaffauth(db, authntest.Verifier{}, accounts)
}

// seedIssuedCode mints a live Owner-vouched issued code for targetUID and
// records ownerStaffID as its voucher, the same two writes VouchHandler
// makes in one request -- done here directly so spend tests don't depend
// on the vouch endpoint working.
func seedIssuedCode(t *testing.T, db *testdb.DB, targetUID, targetStaffID, ownerStaffID string) (code string) {
	t.Helper()
	code, err := authtoken.MintCode(t.Context(), db.App, targetUID, authtoken.PurposeStaffMFARecovery, mfarecoverymail.CodeLifetime, time.Now())
	if err != nil {
		t.Fatalf("MintCode: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO staff_mfa_recovery_vouches (token_hash, staff_id, owner_staff_id) VALUES ($1, $2, $3)`,
		authtoken.Digest(code), targetStaffID, ownerStaffID,
	); err != nil {
		t.Fatalf("seed vouches row: %v", err)
	}
	return code
}

// seedSavedCode inserts one live saved code for staffID directly,
// bypassing reconcileSavedCodes/RotateSavedCodesHandler so spend tests
// don't depend on either working.
func seedSavedCode(t *testing.T, db *testdb.DB, staffID, code string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO staff_mfa_recovery_codes (staff_id, code_hash) VALUES ($1, $2)`,
		staffID, authtoken.Digest(code),
	); err != nil {
		t.Fatalf("seed saved code: %v", err)
	}
}

func liveSavedCodeCount(t *testing.T, db *testdb.DB, staffID string) int {
	t.Helper()
	count := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM staff_mfa_recovery_codes WHERE staff_id = $1 AND used_at IS NULL AND revoked_at IS NULL`, staffID)
	return count
}

func TestSpendMFARecoveryHandler_InvalidRequestBody(t *testing.T) {
	db := testdb.New(t)
	srv := newSpendServer(authntest.NewFakeAccountManager(), db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `not json`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", resp.StatusCode)
	}
}

func TestSpendMFARecoveryHandler_UnknownAddress(t *testing.T) {
	db := testdb.New(t)
	srv := newSpendServer(authntest.NewFakeAccountManager(), db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"nobody@example.com","code":"12345678"}`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", resp.StatusCode)
	}
}

// TestSpendMFARecoveryHandler_UnknownAddressAndWrongCodeAnswerIdentically
// is #168's account-enumeration rule, the AC's own words: a known address
// with a wrong code must read exactly like an unknown address.
func TestSpendMFARecoveryHandler_UnknownAddressAndWrongCodeAnswerIdentically(t *testing.T) {
	db := testdb.New(t)
	accounts := authntest.NewFakeAccountManager()
	accounts.Seed("known-uid", "known@example.com", true)
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	unknown := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"nobody@example.com","code":"12345678"}`)
	defer unknown.Body.Close()
	wrongCode := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"known@example.com","code":"12345678"}`)
	defer wrongCode.Body.Close()

	if unknown.StatusCode != wrongCode.StatusCode {
		t.Fatalf("status codes differ: unknown=%d wrongCode=%d", unknown.StatusCode, wrongCode.StatusCode)
	}
	unknownBody, err1 := readBody(unknown)
	wrongCodeBody, err2 := readBody(wrongCode)
	if err1 != nil || err2 != nil {
		t.Fatalf("read bodies: %v / %v", err1, err2)
	}
	if unknownBody != wrongCodeBody {
		t.Fatalf("bodies differ: unknown=%q wrongCode=%q", unknownBody, wrongCodeBody)
	}
}

func TestSpendMFARecoveryHandler_MissingFields(t *testing.T) {
	db := testdb.New(t)
	srv := newSpendServer(authntest.NewFakeAccountManager(), db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"","code":""}`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", resp.StatusCode)
	}
}

// TestSpendMFARecoveryHandler_IssuedCode covers #605's Owner-vouch path
// end to end: the enrollment clears, no session is minted, every existing
// session ends, and the audit row names the vouching Owner.
func TestSpendMFARecoveryHandler_IssuedCode(t *testing.T) {
	db := testdb.New(t)
	const targetUID = "target-spend-issued"
	targetID := seedStaffWithEmail(t, db, targetUID, "target-issued@example.com")
	const ownerUID = "owner-spend-issued"
	ownerID := testdb.SeedStaff(t, db, ownerUID)

	code := seedIssuedCode(t, db, targetUID, targetID, ownerID)
	authntest.SeedSession(t, db.App, targetUID)

	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, "target-issued@example.com", true)
	accounts.EnrollTOTP(targetUID)
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"target-issued@example.com","code":"`+code+`"}`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", resp.StatusCode)
	}
	if resp.Header.Get("Set-Cookie") != "" {
		t.Fatalf("Set-Cookie = %q, want no session minted", resp.Header.Get("Set-Cookie"))
	}
	if accounts.HasSecondFactor(targetUID) {
		t.Fatal("TOTP enrollment still present, want it cleared")
	}
	if got := authntest.CountFor(t, db.App, targetUID); got != 0 {
		t.Fatalf("session rows = %d, want 0", got)
	}

	var reason, actorStaffID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT reason::text, actor_staff_id FROM staff_auth_events WHERE staff_id = $1`, targetID,
	).Scan(&reason, &actorStaffID); err != nil {
		t.Fatalf("query staff_auth_events: %v", err)
	}
	if reason != "owner_vouched" || actorStaffID != ownerID {
		t.Fatalf("event = (%q, %q), want (owner_vouched, %q)", reason, actorStaffID, ownerID)
	}
	if n := testdb.Scalar[int](t, db.Admin,
		`SELECT count(*) FROM session_notice_outbox WHERE identity_uid = $1 AND kind = 'mfa_recovery_cleared'`, targetUID); n != 1 {
		t.Fatalf("mfa_recovery_cleared notices = %d, want 1", n)
	}
}

// TestSpendMFARecoveryHandler_NoSecondFactor is #4180: with no factor enrolled
// when the code is spent, the sessions end and the row and the mail say that
// alone, for a vouched code and a saved one.
func TestSpendMFARecoveryHandler_NoSecondFactor(t *testing.T) {
	for _, saved := range []bool{false, true} {
		name := "an issued code"
		if saved {
			name = "a saved code"
		}
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			const targetUID, address = "target-no-factor", "target-no-factor@example.com"
			targetID := seedStaffWithEmail(t, db, targetUID, address)
			actorID := targetID
			code := "a-saved-code-plaintext"
			if saved {
				seedSavedCode(t, db, targetID, code)
			} else {
				actorID = testdb.SeedStaff(t, db, "owner-no-factor")
				code = seedIssuedCode(t, db, targetUID, targetID, actorID)
			}
			authntest.SeedSession(t, db.App, targetUID)
			accounts := authntest.NewFakeAccountManager()
			accounts.Seed(targetUID, address, true)
			accounts.ClearSecondFactorsErr = errors.New("nothing to clear")
			srv := newSpendServer(accounts, db)
			defer srv.Close()

			resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"`+address+`","code":"`+code+`"}`)
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusNoContent {
				t.Fatalf("status = %d, want 204", resp.StatusCode)
			}

			if got := authntest.CountFor(t, db.App, targetUID); got != 0 {
				t.Errorf("session rows = %d, want 0", got)
			}
			if got := testdb.Scalar[string](t, db.Admin,
				`SELECT string_agg(reason::text || ' ' || actor_staff_id, ',') FROM staff_auth_events WHERE staff_id = $1`, targetID,
			); got != "recovery_without_second_factor "+actorID {
				t.Errorf("events = %q, want one recovery_without_second_factor by %s", got, actorID)
			}
			if got := testdb.Scalar[string](t, db.Admin,
				`SELECT string_agg(kind::text, ',') FROM session_notice_outbox WHERE identity_uid = $1`, targetUID,
			); got != "session_revoked" {
				t.Errorf("notices = %q, want session_revoked alone", got)
			}
		})
	}
}

// uncheckedAccounts resolves an account and cannot say whether it holds a
// second factor.
type uncheckedAccounts struct{ *authntest.FakeAccountManager }

func (uncheckedAccounts) CountWithoutSecondFactor(context.Context, []string) (int, error) {
	return 0, errors.New("identity platform unreachable")
}

func TestSpendMFARecoveryHandler_FailedCheckLeavesTheCodeUnspent(t *testing.T) {
	db := testdb.New(t)
	const targetUID, address = "target-unchecked", "target-unchecked@example.com"
	targetID := seedStaffWithEmail(t, db, targetUID, address)
	code := seedIssuedCode(t, db, targetUID, targetID, testdb.SeedStaff(t, db, "owner-unchecked"))
	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, address, true)
	accounts.EnrollTOTP(targetUID)
	body := `{"email":"` + address + `","code":"` + code + `"}`

	for _, step := range []struct {
		accounts authn.AccountManager
		want     int
	}{{uncheckedAccounts{accounts}, http.StatusInternalServerError}, {accounts, http.StatusNoContent}} {
		srv := newSpendServer(step.accounts, db)
		resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", body)
		_ = resp.Body.Close()
		srv.Close()
		if resp.StatusCode != step.want {
			t.Fatalf("status = %d, want %d", resp.StatusCode, step.want)
		}
	}
}

// TestSpendMFARecoveryHandler_ReplacedCode is #4180's second box: a second
// vouch kills the first code, and the answer says to use the newest.
func TestSpendMFARecoveryHandler_ReplacedCode(t *testing.T) {
	db := testdb.New(t)
	const targetUID, address = "target-replaced", "target-replaced@example.com"
	targetID := seedStaffWithEmail(t, db, targetUID, address)
	ownerID := testdb.SeedStaff(t, db, "owner-replaced")
	first := seedIssuedCode(t, db, targetUID, targetID, ownerID)
	seedIssuedCode(t, db, targetUID, targetID, ownerID)
	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, address, true)
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"`+address+`","code":"`+first+`"}`)
	defer resp.Body.Close()
	body, err := readBody(resp)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if resp.StatusCode != http.StatusBadRequest || !strings.Contains(body, "only the newest one works") {
		t.Fatalf("answer = %d %q, want 400 saying only the newest code works", resp.StatusCode, body)
	}
}

// TestSpendMFARecoveryHandler_ClearSecondFactorsFailureIs500 covers the
// Admin SDK failure branch clearEnrollmentAndRecord's first call can take
// -- proving a spend that cannot actually clear the factor never reaches
// 204, rather than silently succeeding.
func TestSpendMFARecoveryHandler_ClearSecondFactorsFailureIs500(t *testing.T) {
	db := testdb.New(t)
	const targetUID = "target-spend-clear-fails"
	targetID := seedStaffWithEmail(t, db, targetUID, "target-clear-fails@example.com")
	const ownerUID = "owner-spend-clear-fails"
	ownerID := testdb.SeedStaff(t, db, ownerUID)
	code := seedIssuedCode(t, db, targetUID, targetID, ownerID)

	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, "target-clear-fails@example.com", true)
	accounts.EnrollTOTP(targetUID)
	accounts.ClearSecondFactorsErr = errors.New("admin sdk unreachable")
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"target-clear-fails@example.com","code":"`+code+`"}`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", resp.StatusCode)
	}
}

func TestSpendMFARecoveryHandler_IssuedCodeIsSingleUse(t *testing.T) {
	db := testdb.New(t)
	const targetUID = "target-spend-single-use"
	targetID := seedStaffWithEmail(t, db, targetUID, "target-single-use@example.com")
	const ownerUID = "owner-spend-single-use"
	ownerID := testdb.SeedStaff(t, db, ownerUID)
	code := seedIssuedCode(t, db, targetUID, targetID, ownerID)

	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, "target-single-use@example.com", true)
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	first := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"target-single-use@example.com","code":"`+code+`"}`)
	defer first.Body.Close()
	if first.StatusCode != http.StatusNoContent {
		t.Fatalf("first spend status = %d, want 204", first.StatusCode)
	}

	second := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"target-single-use@example.com","code":"`+code+`"}`)
	defer second.Body.Close()
	if second.StatusCode != http.StatusBadRequest {
		t.Fatalf("second spend status = %d, want 400", second.StatusCode)
	}
}

// TestSpendMFARecoveryHandler_SavedCode covers the sole-Owner self-service
// path: the enrollment clears, the audit row names her as her own actor,
// and a replacement code keeps her live-code count unchanged.
func TestSpendMFARecoveryHandler_SavedCode(t *testing.T) {
	db := testdb.New(t)
	const targetUID = "target-spend-saved"
	targetID := seedStaffWithEmail(t, db, targetUID, "target-saved@example.com")
	const code = "a-saved-code-plaintext"
	seedSavedCode(t, db, targetID, code)

	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(targetUID, "target-saved@example.com", true)
	accounts.EnrollTOTP(targetUID)
	srv := newSpendServer(accounts, db)
	defer srv.Close()

	resp := postJSONTo(t, srv, "/api/staff/mfa-recovery/spend", `{"email":"target-saved@example.com","code":"`+code+`"}`)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", resp.StatusCode)
	}
	if accounts.HasSecondFactor(targetUID) {
		t.Fatal("TOTP enrollment still present, want it cleared")
	}

	var reason, actorStaffID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT reason::text, actor_staff_id FROM staff_auth_events WHERE staff_id = $1`, targetID,
	).Scan(&reason, &actorStaffID); err != nil {
		t.Fatalf("query staff_auth_events: %v", err)
	}
	if reason != "self_service" || actorStaffID != targetID {
		t.Fatalf("event = (%q, %q), want (self_service, %q)", reason, actorStaffID, targetID)
	}

	if got := liveSavedCodeCount(t, db, targetID); got != 1 {
		t.Fatalf("live saved codes = %d, want 1 (the replacement)", got)
	}
}

func readBody(resp *http.Response) (string, error) {
	b, err := io.ReadAll(resp.Body)
	return string(b), err
}
