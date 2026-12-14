package client_test

import (
	"bytes"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// seedInvoicedClient seeds a Client who has been billed: an Engagement, a
// Contract, and one invoice with a PaymentIntent id built from label,
// created an hour ago.
func seedInvoicedClient(t *testing.T, db *testdb.DB, practiceID, clientID, label, status string) {
	t.Helper()
	var engagementID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`,
		clientID, practiceID,
	).Scan(&engagementID); err != nil {
		t.Fatalf("seed engagement: %v", err)
	}
	var contractID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO contracts (engagement_id, prose, merge_field_values, amount_cents)
		 VALUES ($1, 'Ada Lovelace agrees to...', '{"client_name":"Ada Lovelace"}'::jsonb, 15000) RETURNING id`,
		engagementID,
	).Scan(&contractID); err != nil {
		t.Fatalf("seed contract: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO invoices (practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, created_at, reference, due_at, paid_at, billing_mode)
		 VALUES ($1, $2, $3, $4::invoice_status, 150000, now() - interval '1 hour', $3, now() - interval '1 hour' + interval '30 days',
		         CASE WHEN $4::invoice_status = 'paid' THEN now() - interval '1 hour' END, 'stripe')`,
		practiceID, contractID, "pi_"+label, status,
	); err != nil {
		t.Fatalf("seed invoice: %v", err)
	}
}

// TestEraseHandler_RefusesWhileAnInvoiceIsUnsettled -- the Practice cannot
// collect on an invoice once its Client is erased, so the whole act refuses.
func TestEraseHandler_RefusesWhileAnInvoiceIsUnsettled(t *testing.T) {
	for _, status := range []string{"open"} {
		t.Run(status, func(t *testing.T) {
			e := newEraseEnv(t)
			seedInvoicedClient(t, e.DB, e.Practice.ID, e.ClientID, "cus_"+status, status)

			// The code, not the prose, is what tells this refusal from
			// "already erased" -- see EraseHandler's own doc comment.
			// The message still has to name the blocking invoice.
			got := apierrtest.Expect(t, http.MethodPost, e.erasureURL(), http.StatusConflict, e.SignedIn)
			if got.Code != apierr.CodeFailedPrecondition {
				t.Fatalf("code = %q, want %q", got.Code, apierr.CodeFailedPrecondition)
			}
			if !strings.Contains(got.Message, "pi_cus_"+status) {
				t.Fatalf("message = %q, want it to name invoice %q", got.Message, "pi_cus_"+status)
			}
			if erasedAt := testdb.Scalar[*time.Time](t, e.DB.Admin, `SELECT erased_at FROM clients WHERE id = $1`, e.ClientID); erasedAt != nil {
				t.Fatalf("erased_at = %v, want NULL after a refusal", erasedAt)
			}
		})
	}
}

// TestEraseHandler_DeletesHerPortalLoginAndEndsHerSessions covers the
// Portal Account criterion, and the session deletion it implies: deleting
// the account does not by itself sign her out.
func TestEraseHandler_DeletesHerPortalLoginAndEndsHerSessions(t *testing.T) {
	e := newEraseEnv(t)
	const portalUID = "portal-uid-erasure"
	e.seedPortalLogin(portalUID)
	authntest.SeedSession(t, e.DB.App, portalUID)

	e.erase()

	if sessions := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM sessions WHERE identity_uid = $1`, portalUID); sessions != 0 {
		t.Fatalf("portal sessions = %d, want 0 -- she must not still be signed in", sessions)
	}
	if storedUID := testdb.Scalar[*string](t, e.DB.Admin, `SELECT identity_uid FROM client_portal_users WHERE client_id = $1`, e.ClientID); storedUID != nil {
		t.Fatalf("identity_uid = %q, want NULL", *storedUID)
	}
	if portalAccounts := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM portal_accounts WHERE identifier = $1`, portalUID); portalAccounts != 0 {
		t.Fatal("portal_accounts row still exists -- it holds the sign-in address erasure exists to scrub")
	}
}

// TestEraseHandler_RevokesAnUnacceptedPortalInvite -- an invitation
// nobody accepted has no account behind it; the pending token is
// revoked and that is the whole act.
func TestEraseHandler_RevokesAnUnacceptedPortalInvite(t *testing.T) {
	e := newEraseEnv(t)
	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO client_portal_users (client_id, state, invite_token, invite_token_expires_at) VALUES ($1, 'invited', gen_random_uuid(), now() + interval '7 days')`, e.ClientID,
	); err != nil {
		t.Fatalf("seed portal invite: %v", err)
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.erasureURL(), http.StatusOK, e.SignedIn)

	var token *string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT invite_token::text FROM client_portal_users WHERE client_id = $1`, e.ClientID,
	).Scan(&token); err != nil {
		t.Fatalf("read portal user: %v", err)
	}
	if token != nil {
		t.Fatalf("invite_token = %q, want NULL", *token)
	}
}

// portalReach reads what a Practice's client_portal_users row still
// names, and what is left of the login itself -- the three facts #830 is
// about, read together so a test asserts one picture rather than three
// unrelated counts.
func portalReach(t *testing.T, db *testdb.DB, clientID, portalUID string) (linkedUID *string, accounts, sessions int) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT identity_uid FROM client_portal_users WHERE client_id = $1`, clientID,
	).Scan(&linkedUID); err != nil {
		t.Fatalf("read portal user: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM portal_accounts WHERE identifier = $1`, portalUID,
	).Scan(&accounts); err != nil {
		t.Fatalf("count portal accounts: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM sessions WHERE identity_uid = $1`, portalUID,
	).Scan(&sessions); err != nil {
		t.Fatalf("count portal sessions: %v", err)
	}
	return linkedUID, accounts, sessions
}

// erasureScopeRaw reads the plaintext 'erased' activity row's diff as it
// was written -- what the act says it covered, in the erasing Practice's
// own history, with nothing decoded away.
func erasureScopeRaw(t *testing.T, db *testdb.DB, clientID string) []byte {
	t.Helper()
	var diff []byte
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT diff FROM activity WHERE subject_kind = 'client' AND subject_id = $1 AND action = 'erased'`, clientID,
	).Scan(&diff); err != nil {
		t.Fatalf("query erased activity row: %v", err)
	}
	return diff
}

// TestEraseHandler_LeavesTheLoginAnotherPracticeStillReaches is #830's
// scenario: one woman, one Portal Account, a Client record at two
// Practices (the shape ADR-0015 states and 00081 made reachable). The
// first Practice to erase her takes only its own link; the second, being
// the last one out, takes the login and her sessions with it.
//
// The erasing Practice is told the same thing in both halves --
// portalAccountQueued true, and a scope naming the portal link -- so
// nothing in its own history or its own response says whether another
// Practice serves her, which is the fact ADR-0015 keeps inside the
// portal.
func TestEraseHandler_LeavesTheLoginAnotherPracticeStillReaches(t *testing.T) {
	db := testdb.New(t)
	const uidA = "owner-erase-portal-shared-a"
	const uidB = "owner-erase-portal-shared-b"
	const portalUID = "portal-uid-two-practices"
	// jscpd:ignore-start -- the two-Practice, one-login fixture is the same scene erase_feedback_test.go sets; both tests carry it whole
	practiceA, staffA := testdb.SeedStaffAtNewPractice(t, db, uidA, []string{ownerRole}, "employee")
	practiceB, staffB := testdb.SeedStaffAtNewPractice(t, db, uidB, []string{ownerRole}, "employee")
	clientA := seedFullClient(t, db, practiceA, staffA)
	clientB := seedFullClient(t, db, practiceB, staffB)
	testdb.SeedPortalAccount(t, db, portalUID, portalUID+"@example.com")
	testdb.AttachPortalUser(t, db, portalUID, clientA)
	testdb.AttachPortalUser(t, db, portalUID, clientB)
	// jscpd:ignore-end
	authntest.SeedSession(t, db.App, portalUID)

	srvA, sessionA := newServer(t, db, uidA)
	defer srvA.Close()
	respA := postErasure(t, sessionA, srvA, practiceA, clientA)
	defer respA.Body.Close()
	reqtest.RequireStatus(t, respA, http.StatusOK)

	linkedA, accounts, sessions := portalReach(t, db, clientA, portalUID)
	if linkedA != nil {
		t.Fatalf("the erasing Practice's identity_uid = %q, want NULL", *linkedA)
	}
	if accounts != 1 {
		t.Fatalf("portal_accounts rows = %d, want 1 -- the other Practice's Client still reaches this login", accounts)
	}
	if sessions != 1 {
		t.Fatalf("portal sessions = %d, want 1 -- one Practice's erasure must not sign her out of another's portal", sessions)
	}

	linkedB, _, _ := portalReach(t, db, clientB, portalUID)
	if linkedB == nil || *linkedB != portalUID {
		t.Fatalf("the other Practice's identity_uid = %v, want %q untouched", linkedB, portalUID)
	}

	scopeA := erasureScopeRaw(t, db, clientA)

	srvB, sessionB := newServer(t, db, uidB)
	defer srvB.Close()
	respB := postErasure(t, sessionB, srvB, practiceB, clientB)
	defer respB.Body.Close()
	if respB.StatusCode != http.StatusOK {
		t.Fatalf("second erasure status = %d, want %d", respB.StatusCode, http.StatusOK)
	}

	linkedB, accounts, sessions = portalReach(t, db, clientB, portalUID)
	if linkedB != nil {
		t.Fatalf("the last Practice's identity_uid = %q, want NULL", *linkedB)
	}
	if accounts != 0 {
		t.Fatal("portal_accounts row still exists -- the last un-erased Client is gone, so the login goes with her")
	}
	if sessions != 0 {
		t.Fatalf("portal sessions = %d, want 0 -- she must not still be signed in", sessions)
	}

	// The two Practices' own records of the act read identically. A
	// Practice that keeps a login alive and a Practice that takes it away
	// are told the same thing, so no Owner can read the existence of
	// another Practice off her own erasure's history -- the erasing
	// Practice's half of ADR-0015's "no Client fact crosses a Practice".
	if scopeB := erasureScopeRaw(t, db, clientB); !bytes.Equal(scopeA, scopeB) {
		t.Fatalf("erasure scopes differ:\n  survived login: %s\n  deleted login:  %s", scopeA, scopeB)
	}
	var scope struct {
		PortalAccount bool `json:"portalAccount"`
	}
	if err := json.Unmarshal(scopeA, &scope); err != nil {
		t.Fatalf("decode erasure scope: %v", err)
	}
	if !scope.PortalAccount {
		t.Fatal("erasureScope.portalAccount = false, want true -- her portal link at this Practice was removed")
	}
}

// seedPortalLogin gives the Client a Portal Account that has accepted its
// invitation.
func (e *eraseEnv) seedPortalLogin(portalUID string) {
	e.T.Helper()
	testdb.SeedPortalAccount(e.T, e.DB, portalUID, portalUID+"@example.com")
	e.Exec(`INSERT INTO client_portal_users (client_id, identity_uid, state) VALUES ($1, $2, 'accepted')`, e.ClientID, portalUID)
}
