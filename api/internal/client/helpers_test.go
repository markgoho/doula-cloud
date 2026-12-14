package client_test

import (
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// testSarah is shared across handlers_test.go's dedup fixtures, per
// golangci-lint's goconst check.
const testSarah = "Sarah"

// testHaddad, testNewEmail, testMaya and testStub are #814's own shared
// fixtures crossing golangci-lint's goconst threshold across
// collision_test.go, merge_test.go and handlers_test.go.
const (
	testHaddad   = "Haddad"
	testNewEmail = "new@example.com"
	testMaya     = "Maya"
	testStub     = "Stub"
	testNadia    = "Nadia"
	testFletcher = "Fletcher"
	// testNadiaEmail crossed the threshold when #1829 moved the search's
	// cases from query strings into SearchRequest bodies.
	testNadiaEmail = "nadia@example.com"
)

// newServer mounts this package's whole surface through client.Mount --
// the same call main.go makes on the real GatedRouter and
// idempotency.Router -- and seeds a live session for uid, returning the
// token its __session cookie carries, since #151 the cookie is the only
// credential the middleware reads. tasknudge.NoOpEnqueuer{} stands in for
// EraseHandler's nudge: no test in this package asserts on a tasknudge
// enqueue, only on the erasure outbox rows EraseHandler writes directly.
func newServer(t *testing.T, db *testdb.DB, uid string) (srv *httptest.Server, session string) {
	t.Helper()
	return fixture.ServeStaff(t, db, uid, mountClient)
}

func mountClient(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
	client.Mount(g, ir, tasknudge.NoOpEnqueuer{})
}

const (
	doulaRole = "doula"
	// ownerRole is named once for the same reason doulaRole is:
	// golangci-lint's goconst check counts the literal across this
	// package's whole test surface, and #394's erasure tests seed a
	// third Owner.
	ownerRole = "owner"
	// pendingStatus is the one status string this package's tests assert
	// on from two unrelated places -- a portal invite that has not been
	// accepted, and an erasure act that has not run.
	pendingStatus = "pending"
	// deadLetteredStatus is the shared terminal-failure status, asserted
	// on by both the portal-invite outbox tests and #394's erasure ones.
	deadLetteredStatus = "dead_lettered"
	// adminRole mirrors ownerRole's own reasoning -- #264's rollup tests
	// seed a real Admin membership, on top of erase_test.go's existing
	// Admin-role literals.
	adminRole = "admin"
	// openInvoiceStatus is #264's rollup tests' own repeated literal, on
	// top of erasure_outbox_test.go's existing one.
	openInvoiceStatus = "open"
)

// seedClientFull inserts a Client row with given name, family name, email
// and date of birth all set -- what #814's collision-predicate tests need
// and seedClient's single given-name field can't provide (given_name
// alone there carries a whole "Jane Doe"-shaped string, with family_name
// left NULL). dateOfBirth is "" to leave it unset. Stays local rather
// than moving to testdb: family_name/date_of_birth are collision-check
// fields only this package's own predicate tests read.
func seedClientFull(t *testing.T, db *testdb.DB, practiceID, givenName, familyName, email, dateOfBirth string) (clientID string) {
	t.Helper()

	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name, family_name, email, date_of_birth)
		 VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, '')::date) RETURNING id`,
		practiceID, givenName, familyName, email, dateOfBirth,
	).Scan(&clientID); err != nil {
		t.Fatalf("seed client: %v", err)
	}
	return clientID
}

// seedEngagementForClient inserts a second (or third) Engagement onto an
// already-seeded clientID -- testdb.SeedEngagementInStatus only ever
// seeds a Client's first, so a test proving a Client can hold more than
// one concurrent open Engagement (ADR-0017) needs this to add the rest.
// Stays local under this name rather than testdb: the "add another
// Engagement to an existing Client" shape is this package's own, not
// duplicated by any other package's fixture.
func seedEngagementForClient(t *testing.T, db *testdb.DB, clientID, practiceID, status, kind string) (engagementID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagements (client_id, practice_id, status, kind, ending_reason, birth_outcome)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		clientID, practiceID, status, kind,
		testdb.EndingReasonForStatus(status), testdb.BirthOutcomeForStatus(status),
	).Scan(&engagementID); err != nil {
		t.Fatalf("seed engagement: %v", err)
	}
	return engagementID
}

// seedPendingRequest inserts a pending engagement_requests row for
// clientID -- ADR-0017's Engagement Request record, in its default
// 'pending' state.
func seedPendingRequest(t *testing.T, db *testdb.DB, practiceID, clientID, staffID, kind string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by) VALUES ($1, $2, $3, $4)`,
		practiceID, clientID, kind, staffID,
	); err != nil {
		t.Fatalf("seed pending request: %v", err)
	}
}

// seedRefusedRequest inserts a refused engagement_requests row for
// clientID -- ADR-0017's "Refusal, and the Client it leaves behind": a
// recorded state with a required reason, no Engagement, and nothing else
// built for her.
func seedRefusedRequest(t *testing.T, db *testdb.DB, practiceID, clientID, staffID, kind string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, state, decided_by, decided_at, reason)
		 VALUES ($1, $2, $3, $4, 'refused', $4, now(), 'not now')`,
		practiceID, clientID, kind, staffID,
	); err != nil {
		t.Fatalf("seed refused request: %v", err)
	}
}

// seedFieldTemplate inserts a client_field_templates row for practiceID
// directly, bypassing clientfieldtemplate.PutHandler -- for tests
// exercising resolveFields' live-read against the template in isolation
// from that package's own write path.
func seedFieldTemplate(t *testing.T, db *testdb.DB, practiceID, fieldsJSON string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO client_field_templates (practice_id, fields) VALUES ($1, $2)
		 ON CONFLICT (practice_id) DO UPDATE SET fields = EXCLUDED.fields`,
		practiceID, fieldsJSON,
	); err != nil {
		t.Fatalf("seed field template: %v", err)
	}
}

// seedGrantedAttachmentWithFee mirrors testdb.SeedGrantedAttachment but also
// sets fee_amount_cents -- ADR-0008's own agreed fee, for the Clients
// list rollup's contractor-only field (#264).
func seedGrantedAttachmentWithFee(t *testing.T, db *testdb.DB, engagementID, staffID string, feeAmountCents int64) {
	t.Helper()
	seedAttachmentWithFee(t, db, engagementID, staffID, false, feeAmountCents)
}

// seedAttachmentWithFee is a granted testdb.SeedAttachment plus a
// fee_amount_cents value -- #742's rollup tests need an ended attachment
// to carry its own distinct fee, so deleting the SQL condition that is
// supposed to keep it hidden surfaces a visibly wrong fee rather than a
// silent nil either way. Only a granted attachment can carry a fee
// (00173's engagement_attachments_fee_only_when_granted).
func seedAttachmentWithFee(t *testing.T, db *testdb.DB, engagementID, staffID string, ended bool, feeAmountCents int64) {
	t.Helper()
	ending := "NULL, NULL, NULL"
	if ended {
		ending = "now(), $2, 'taken_off'"
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason, fee_amount_cents)
		 VALUES ($1, $2, 'granted', $2, `+ending+`, $3)`,
		engagementID, staffID, feeAmountCents,
	); err != nil {
		t.Fatalf("seed attachment with fee (ended=%v): %v", ended, err)
	}
}

// seedClientContract inserts a Contract row for engagementID at status,
// bypassing contracts.PostContractHandler -- for a test that only needs
// the status a Clients-list rollup line reads, not the merge-field
// machinery around it. Stays local under this name rather than testdb:
// contracts/template_test.go's own seedContract sets prose for a
// template-rendering test, a different concern from this one status-only
// rollup fixture.
func seedClientContract(t *testing.T, db *testdb.DB, engagementID, status string) (contractID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at, voided_at) VALUES ($1, $2, '', 15000, CASE WHEN $2::contract_status <> 'draft' THEN now() END, CASE WHEN $2::contract_status = 'signed' THEN now() END, CASE WHEN $2::contract_status = 'voided' THEN now() END) RETURNING id`,
		engagementID, status,
	).Scan(&contractID); err != nil {
		t.Fatalf("seed contract: %v", err)
	}
	return contractID
}

// seedClientInvoice inserts an Invoice row against contractID at status,
// bypassing payments.PostInvoiceHandler and Stripe entirely --
// stripe_payment_intent_id only needs to be a unique string here, never a real
// Stripe id. Stays local under this name rather than testdb:
// payments/invoice_test.go's own seedInvoice takes a created_at and
// returns the invoiceID, both of which its ordering assertions need and
// this package's rollup fixture doesn't.
func seedClientInvoice(t *testing.T, db *testdb.DB, practiceID, contractID, status string, amountCents int64) (invoiceID string) {
	t.Helper()
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO invoices (practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, reference, due_at, paid_at, billing_mode)
		 VALUES ($1, $2, gen_random_uuid()::text, $3::invoice_status, $4, gen_random_uuid()::text, now() + interval '30 days',
		         CASE WHEN $3::invoice_status = 'paid' THEN now() END, 'stripe') RETURNING id`,
		practiceID, contractID, status, amountCents,
	).Scan(&invoiceID); err != nil {
		t.Fatalf("seed invoice: %v", err)
	}
	return invoiceID
}

// seedPendingOutboxRow inserts a pending client_portal_users +
// portal_invite_outbox pair for clientID, mirroring what
// portalinvite.invite() leaves behind right after a Staff member sends an
// invite -- used to prove EditHandler revokes it on an email change.
func seedPendingOutboxRow(t *testing.T, db *testdb.DB, clientID string) (outboxID string) {
	t.Helper()

	var portalUserID string
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO client_portal_users (client_id, state, invite_token, invite_token_expires_at) VALUES ($1, 'invited', gen_random_uuid(), now() + interval '7 days') RETURNING id`,
		clientID,
	).Scan(&portalUserID); err != nil {
		t.Fatalf("seed portal user: %v", err)
	}
	if err := db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO portal_invite_outbox (client_portal_user_id) VALUES ($1) RETURNING id`,
		portalUserID,
	).Scan(&outboxID); err != nil {
		t.Fatalf("seed outbox row: %v", err)
	}
	return outboxID
}

// seedAcceptedPortalUser inserts an accepted (identity_uid set)
// client_portal_users row for clientID -- the state accept.go leaves
// behind, which ListHandler's portalInviteStatus reads as "accepted"
// regardless of what portal_invite_outbox says.
func seedAcceptedPortalUser(t *testing.T, db *testdb.DB, clientID string) {
	t.Helper()
	identityUID := "identity-" + clientID
	testdb.SeedPortalAccount(t, db, identityUID, identityUID+"@example.com")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO client_portal_users (client_id, state, identity_uid) VALUES ($1, 'accepted', $2)`,
		clientID, identityUID,
	); err != nil {
		t.Fatalf("seed accepted portal user: %v", err)
	}
}

// outboxStatus reads status/last_error for outboxID.
func outboxStatus(t *testing.T, db *testdb.DB, outboxID string) (status, lastError string) {
	t.Helper()
	var le any
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT status, last_error FROM portal_invite_outbox WHERE id = $1`, outboxID,
	).Scan(&status, &le); err != nil {
		t.Fatalf("read outbox row: %v", err)
	}
	if le != nil {
		lastError, _ = le.(string)
	}
	return status, lastError
}

// env is what a handler test in this package starts from: a Practice with
// this package's whole surface mounted on a server and one Staff member at
// the screen, an employee Doula unless signedInAs says otherwise. Each test
// seeds the Clients and Engagements it is about.
type env struct {
	*fixture.Scene
}

type envOption = fixture.SceneOption

var signedInAs = fixture.SignedInAs

// newEnv mounts this package's whole surface through client.Mount -- the
// same call main.go makes on the real GatedRouter and idempotency.Router.
// tasknudge.NoOpEnqueuer{} stands in for EraseHandler's nudge: no test in
// this package asserts on a tasknudge enqueue, only on the erasure outbox
// rows EraseHandler writes directly.
func newEnv(t *testing.T, opts ...envOption) *env {
	t.Helper()
	mount := fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		client.Mount(g, ir, tasknudge.NoOpEnqueuer{})
	})
	return &env{fixture.NewScene(t, mount, opts...)}
}

// clientURL is a Client's route plus tail.
func (e *env) clientURL(clientID, tail string) string {
	return e.PracticeURL("/clients/" + clientID + tail)
}

// newClient is a Client at the Practice with only a given name, and no
// Engagement.
func (e *env) newClient(givenName string) (clientID string) {
	e.T.Helper()
	return testdb.SeedNamedClient(e.T, e.DB, e.Practice.ID, givenName, "")
}

// attachedClient is a Client at the Practice with an active Engagement, the
// shape the merge treats as carrying history.
func (e *env) attachedClient(name, email string) (clientID string) {
	e.T.Helper()
	clientID, _ = testdb.SeedEngagementInStatus(e.T, e.DB, e.Practice.ID, name, email, "active")
	return clientID
}

// merge folds the Client open for editing into otherID and requires want.
// A request naming no given name takes the open Client's own.
func (e *env) merge(sourceID string, req client.MergeRequest, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.clientURL(sourceID, "/merge"), want, e.SignedIn, reqtest.JSON(req))
}

// mergeOK is merge answered with 200, returning the survivor's folded
// record and what moved.
func (e *env) mergeOK(sourceID string, req client.MergeRequest) client.MergeResponse {
	e.T.Helper()
	return reqtest.Expect[client.MergeResponse](e.T, http.MethodPost, e.clientURL(sourceID, "/merge"), http.StatusOK, e.SignedIn, reqtest.JSON(req))
}

// eraseEnv is what an erasure test starts from: an env whose Owner is
// signed in, and one Client with every identifying column filled in -- the
// state an erasure has something to do to.
type eraseEnv struct {
	*env
	ClientID string
}

func newEraseEnv(t *testing.T, opts ...envOption) *eraseEnv {
	t.Helper()
	e := newEnv(t, append([]envOption{signedInAs(fixture.Owner())}, opts...)...)
	return &eraseEnv{env: e, ClientID: seedFullClient(t, e.DB, e.Practice.ID, e.Staff.ID)}
}

// erasureURL is the route that erases the Client.
func (e *eraseEnv) erasureURL() string { return e.clientURL(e.ClientID, "/erasure") }

// erase erases the Client as the person at the screen.
func (e *eraseEnv) erase() {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.erasureURL(), http.StatusOK, e.SignedIn)
}

// activeEngagement is an active birth for the Client.
func (e *eraseEnv) activeEngagement() (engagementID string) {
	e.T.Helper()
	return seedEngagementForClient(e.T, e.DB, e.ClientID, e.Practice.ID, "active", "birth")
}

// paidInvoice is a paid Invoice on a signed Contract on an active birth for
// the Client.
func (e *eraseEnv) paidInvoice() (invoiceID string) {
	e.T.Helper()
	contractID := seedClientContract(e.T, e.DB, e.activeEngagement(), "signed")
	return seedClientInvoice(e.T, e.DB, e.Practice.ID, contractID, "paid", 15000)
}

// readErasureScope decodes what the erasure's activity row says it swept
// into scope.
func (e *eraseEnv) readErasureScope(scope any) {
	e.T.Helper()
	diff := testdb.Scalar[[]byte](e.T, e.DB.Admin,
		`SELECT diff FROM activity WHERE subject_kind = 'client' AND subject_id = $1 AND action = 'erased'`, e.ClientID)
	if err := json.Unmarshal(diff, scope); err != nil {
		e.T.Fatalf("decode erasure scope: %v", err)
	}
}

// detail reads the Client as the Owner.
func (e *eraseEnv) detail() client.DetailResponse {
	e.T.Helper()
	return reqtest.Expect[client.DetailResponse](e.T, http.MethodGet, e.clientURL(e.ClientID, ""), http.StatusOK, e.SignedIn)
}

// activity reads the first page of the Client's Activity as the Owner.
func (e *eraseEnv) activity() client.RecordActivityPage {
	e.T.Helper()
	return reqtest.Expect[client.RecordActivityPage](e.T, http.MethodGet, e.clientURL(e.ClientID, "/activity"), http.StatusOK, e.SignedIn)
}
