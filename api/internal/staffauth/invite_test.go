package staffauth_test

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// recordingEnqueuer stands in for the Cloud Tasks nudge, so a test can
// assert the invite registered one without a queue existing.
type recordingEnqueuer struct{ fired []tasknudge.OutboxType }

func (e *recordingEnqueuer) Enqueue(_ context.Context, kind tasknudge.OutboxType) error {
	e.fired = append(e.fired, kind)
	return nil
}

func newInviteServer(t *testing.T, db *testdb.DB, uid string) (srv *httptest.Server, session string, enq *recordingEnqueuer) {
	t.Helper()
	enq = &recordingEnqueuer{}
	mux := http.NewServeMux()
	g := staffauth.NewGatedRouter(mux, db.App)
	ir := idempotency.NewRouter(g, db.App)
	staffauth.Mount(g, ir, db.App, authntest.Verifier{}, authntest.NewFakeAccountManager(), enq,
		func(ctx context.Context, tx *sql.Tx, address string) (bool, error) {
			return mailsuppress.Active(ctx, tx, address)
		}, objectstore.NewMemoryStore())
	return httptest.NewServer(mux), authntest.SeedSession(t, db.App, uid), enq
}

func postInvite(t *testing.T, srv *httptest.Server, session, practiceID string, body any) *http.Response {
	t.Helper()
	payload, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}
	return doInviteRequest(t, srv, session, "/api/practices/"+practiceID+"/staff/invitations", payload)
}

func doInviteRequest(t *testing.T, srv *httptest.Server, session, path string, payload []byte) *http.Response {
	t.Helper()
	return reqtest.Post(t, srv.URL+path, reqtest.Session(session), reqtest.RawJSON(payload), reqtest.Header("X-Confirmed", "true"))
}

// TestInviteHandler_CreatesInvitationAndNoStaffRow is the ticket's
// headline claim (#316, #291): inviting somebody produces an Invitation
// and nothing else. The staff row that used to be created here is what
// left a member behind who could never sign in.
func TestInviteHandler_CreatesInvitationAndNoStaffRow(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-invites"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)

	srv, session, enq := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "  Lena@Example.com ", Roles: []string{doulaRole}, EmploymentType: contractorType,
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[staffauth.InviteResponse](t, resp)
	if created.InvitationID == "" || created.ExpiresAt == "" {
		t.Fatalf("response = %+v, want an invitation id and expiry", created)
	}

	var address, roles, employmentType, digest, invitedBy string
	var expiresAt time.Time
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT address, array_to_string(roles, ','), employment_type::text, token_digest, invited_by, expires_at
		 FROM practice_invitations WHERE id = $1`, created.InvitationID,
	).Scan(&address, &roles, &employmentType, &digest, &invitedBy, &expiresAt); err != nil {
		t.Fatalf("read invitation: %v", err)
	}
	if address != "lena@example.com" {
		t.Fatalf("address = %q, want it normalized", address)
	}
	if roles != doulaRole || employmentType != contractorType {
		t.Fatalf("roles/employmentType = %q/%q, want the invited membership", roles, employmentType)
	}
	if invitedBy != ownerID {
		t.Fatalf("invitedBy = %q, want the Owner %q", invitedBy, ownerID)
	}
	if expiresAt.Before(time.Now().Add(6 * 24 * time.Hour)) {
		t.Fatalf("expiresAt = %v, want roughly 7 days out", expiresAt)
	}

	// The mailable token lives only in the outbox row; the Invitation
	// keeps its digest, and the Owner's response keeps neither.
	token := testdb.Scalar[string](t, db.Admin, `SELECT invite_token::text FROM staff_invite_outbox WHERE invitation_id = $1`, created.InvitationID)
	if staffauth.TokenDigest(token) != digest {
		t.Fatalf("stored digest does not match the queued token")
	}

	staffCount := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM staff WHERE lower(email) = 'lena@example.com'`)
	if staffCount != 0 {
		t.Fatalf("staff rows for the invitee = %d, want 0", staffCount)
	}

	if len(enq.fired) != 1 || enq.fired[0] != tasknudge.StaffInvite {
		t.Fatalf("nudges fired = %v, want one staff-invite", enq.fired)
	}
}

// TestInviteHandler_ReInviteRotatesTheSameInvitation pins that a second
// invite to one address rotates rather than adding a second pending row
// -- the invitation-era rerun of the duplicate-row shape #291 found.
func TestInviteHandler_ReInviteRotatesTheSameInvitation(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-reinvites"
	_, practiceID := seedOwnerMembership(t, db, ownerUID)

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	first := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "again@example.com", Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer first.Body.Close()
	created := reqtest.Decode[staffauth.InviteResponse](t, first)

	second := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "AGAIN@example.com", Roles: []string{adminRole}, EmploymentType: contractorType,
	})
	defer second.Body.Close()
	if second.StatusCode != http.StatusOK {
		t.Fatalf("re-invite status = %d, want %d", second.StatusCode, http.StatusOK)
	}
	rotated := reqtest.Decode[staffauth.InviteResponse](t, second)
	if rotated.InvitationID != created.InvitationID {
		t.Fatalf("re-invite created a second Invitation (%q vs %q)", rotated.InvitationID, created.InvitationID)
	}

	pending := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM practice_invitations WHERE practice_id = $1 AND status = 'pending'`, practiceID)
	if pending != 1 {
		t.Fatalf("pending invitations = %d, want 1", pending)
	}

	// The rotated row carries the roles typed the second time, not the
	// first: re-inviting is re-deciding the Membership, not resending.
	var roles, employmentType string
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT array_to_string(roles, ','), employment_type::text FROM practice_invitations WHERE id = $1`,
		created.InvitationID,
	).Scan(&roles, &employmentType); err != nil {
		t.Fatalf("read rotated invitation: %v", err)
	}
	if roles != adminRole || employmentType != contractorType {
		t.Fatalf("rotated membership = %q/%q, want the second invite's", roles, employmentType)
	}

	// Each send is its own row on the Practice's feed: the invite, then
	// the re-invite, both naming this one Invitation.
	got := readInvitationActivity(t, db, practiceID)
	if len(got) != 2 || got[0].action != string(activity.ActionStaffInvited) || got[1].action != string(activity.ActionStaffInvitationResent) ||
		got[0].invitationID != created.InvitationID || got[1].invitationID != created.InvitationID {
		t.Fatalf("invitation activity = %+v, want staff_invited then staff_invitation_resent on %s", got, created.InvitationID)
	}
}

// TestInviteHandler_ReInviteKeepsWhoFirstInvited proves a re-invite
// rotates the token and expiry without rewriting who first invited this
// address and when: those stay on the row, and the re-sender and her
// moment are the re-invite's own activity row.
func TestInviteHandler_ReInviteKeepsWhoFirstInvited(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-resends"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)
	firstInviter := testdb.SeedStaffAtPractice(t, db, practiceID, "first-inviter", []string{"owner"}, employeeType)
	invitationID := seedInvitation(t, db, practiceID, firstInviter, "resend@example.com", "{doula}", employeeType, time.Now().Add(-time.Hour))
	createdAt := testdb.Scalar[time.Time](t, db.Admin, `SELECT created_at FROM practice_invitations WHERE id = $1`, invitationID)

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "resend@example.com", Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)

	var invitedBy string
	var stillCreatedAt, expiresAt time.Time
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT invited_by, created_at, expires_at FROM practice_invitations WHERE id = $1`, invitationID,
	).Scan(&invitedBy, &stillCreatedAt, &expiresAt); err != nil {
		t.Fatalf("read invitation: %v", err)
	}
	if invitedBy != firstInviter || !stillCreatedAt.Equal(createdAt) {
		t.Fatalf("invited_by/created_at = %s/%v, want the first invite's %s/%v", invitedBy, stillCreatedAt, firstInviter, createdAt)
	}
	if !expiresAt.After(time.Now().Add(6 * 24 * time.Hour)) {
		t.Fatalf("expires_at = %v, want a fresh lifetime", expiresAt)
	}
	got := readInvitationActivity(t, db, practiceID)
	if len(got) != 1 || got[0].action != string(activity.ActionStaffInvitationResent) || got[0].actor != ownerID {
		t.Fatalf("invitation activity = %+v, want one resend by %s", got, ownerID)
	}
}

func TestInviteHandler_AlreadyAMemberConflicts(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-invites-a-member"
	_, practiceID := seedOwnerMembership(t, db, ownerUID)
	memberID := seedStaffWithEmail(t, db, "already-here", "here@example.com")
	seedMembership(t, db, practiceID, memberID)

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "HERE@example.com", Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusConflict)
	// docs/api-design.md section 7's own worked example (#488): a rule
	// only the server knows, said in the reader's words and keyed onto
	// the control that caused it.
	if details := decodeDetails(t, resp); details["email"] != staffauth.MsgMembershipAlreadyHeld {
		t.Fatalf("details = %v, want email entry", details)
	}
}

// TestInviteHandler_SuppressedAddressRefused is #861's AC: a Staff
// invitation to a currently-suppressed address is refused at the
// endpoint, before any row is written -- the same claim #789 proves for
// the Client portal invite, but here as a 400 field error (the address
// arrives fresh in the request body) rather than #789's stored-record
// 409.
func TestInviteHandler_SuppressedAddressRefused(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-invites-suppressed"
	_, practiceID := seedOwnerMembership(t, db, ownerUID)
	const email = "suppressed@example.com"
	if err := mailsuppress.Record(t.Context(), db.Admin, email, mailsuppress.CauseBounce, "evt-861"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}

	srv, session, enq := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: email, Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
	refusal := apierrtest.Decode(t, resp)
	if refusal.Code != apierr.CodeInvalidArgument {
		t.Fatalf("code = %q, want %q", refusal.Code, apierr.CodeInvalidArgument)
	}
	if refusal.Details["email"] != staffauth.MsgAddressBlocked {
		t.Fatalf("details = %v, want an email entry naming Blocked email addresses", refusal.Details)
	}

	invitationCount := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM practice_invitations WHERE practice_id = $1 AND lower(address) = $2`, practiceID, email)
	if invitationCount != 0 {
		t.Fatalf("expected no practice_invitations row for a refused invite, got %d", invitationCount)
	}

	outboxCount := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM staff_invite_outbox`)
	if outboxCount != 0 {
		t.Fatalf("expected no staff_invite_outbox row for a refused invite, got %d", outboxCount)
	}
	if len(enq.fired) != 0 {
		t.Fatalf("nudges fired = %v, want none for a refused invite", enq.fired)
	}
}

// TestInviteHandler_ClearedSuppressionAllowsInvite is #861's other AC: a
// suppression that has been cleared (#744) lets the same invitation
// through unchanged.
func TestInviteHandler_ClearedSuppressionAllowsInvite(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-invites-cleared"
	_, practiceID := seedOwnerMembership(t, db, ownerUID)
	const email = "cleared@example.com"
	if err := mailsuppress.Record(t.Context(), db.Admin, email, mailsuppress.CauseBounce, "evt-861-cleared"); err != nil {
		t.Fatalf("seed suppression: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE email_suppressions SET cleared_at = now() WHERE address = $1`,
		mailsuppress.Normalize(email),
	); err != nil {
		t.Fatalf("clear suppression: %v", err)
	}

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: email, Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusCreated)
}

func TestInviteHandler_Rejects(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-invite-validation"
	_, practiceID := seedOwnerMembership(t, db, ownerUID)

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	// One well-formed address, reused so each case fails for the one
	// reason it names.
	const validAddress = "a@example.com"
	cases := []struct {
		name string
		body staffauth.InviteRequest
	}{
		{"no address", staffauth.InviteRequest{Roles: []string{doulaRole}, EmploymentType: employeeType}},
		{"no roles", staffauth.InviteRequest{Email: validAddress, EmploymentType: employeeType}},
		{"unknown role", staffauth.InviteRequest{Email: validAddress, Roles: []string{"superuser"}, EmploymentType: employeeType}},
		{"unknown employment type", staffauth.InviteRequest{Email: validAddress, Roles: []string{doulaRole}, EmploymentType: "volunteer"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resp := postInvite(t, srv, session, practiceID, tc.body)
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, http.StatusBadRequest)
		})
	}

	// #1912: the invite form opens with no employment type chosen, so the
	// server refuses an empty one too, keyed onto the group the page
	// draws, in the same words as the page's own check.
	t.Run("no employment type", func(t *testing.T) {
		resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{Email: validAddress, Roles: []string{doulaRole}})
		defer resp.Body.Close()
		reqtest.RequireStatus(t, resp, http.StatusBadRequest)
		if details := decodeDetails(t, resp); details["employmentType"] != staffauth.MsgEmploymentTypeNeeded {
			t.Fatalf("details[employmentType] = %q, want %q", details["employmentType"], staffauth.MsgEmploymentTypeNeeded)
		}
	})

	t.Run("invalid body", func(t *testing.T) {
		resp := doInviteRequest(t, srv, session, "/api/practices/"+practiceID+"/staff/invitations", []byte("not json"))
		defer resp.Body.Close()
		reqtest.RequireStatus(t, resp, http.StatusBadRequest)
	})
}

func TestInviteHandler_NonOwnerForbidden(t *testing.T) {
	db := testdb.New(t)
	const doulaUID = "doula-invites"
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, doulaUID, []string{doulaRole}, employeeType) // '{doula}'

	srv, session, _ := newInviteServer(t, db, doulaUID)
	defer srv.Close()

	resp := postInvite(t, srv, session, practiceID, staffauth.InviteRequest{
		Email: "nope@example.com", Roles: []string{doulaRole}, EmploymentType: employeeType,
	})
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusForbidden)
}

func TestRevokeInvitationHandler_Success(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-revokes"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)
	invitationID := seedInvitation(t, db, practiceID, ownerID, "revoke-me@example.com", "{doula}", employeeType, time.Now().Add(time.Hour))

	revokeAsOwner(t, db, ownerUID, practiceID, invitationID)

	var status, revokedBy string
	var revokedAt time.Time
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT status::text, revoked_by, revoked_at FROM practice_invitations WHERE id = $1`, invitationID,
	).Scan(&status, &revokedBy, &revokedAt); err != nil {
		t.Fatalf("read revoked invitation: %v", err)
	}
	if status != statusRevoked || revokedBy != ownerID || revokedAt.IsZero() {
		t.Fatalf("revoked row = %q/%q/%v, want the actor and moment recorded", status, revokedBy, revokedAt)
	}

	// "Who withdrew it, and when" is on the Practice's feed too, at the
	// instant the row records.
	got := readInvitationActivity(t, db, practiceID)
	if len(got) != 1 || got[0].action != string(activity.ActionStaffInvitationRevoked) || got[0].actor != ownerID ||
		got[0].invitationID != invitationID || !got[0].at.Equal(revokedAt) {
		t.Fatalf("invitation activity = %+v, want one revoke by %s at %v", got, ownerID, revokedAt)
	}
}

func TestRevokeInvitationHandler_NotFound(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-revokes-nothing"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	t.Run("no such invitation", func(t *testing.T) {
		resp := doInviteRequest(t, srv, session,
			"/api/practices/"+practiceID+"/staff/invitations/"+emptyUUID+"/revoke", nil)
		defer resp.Body.Close()
		reqtest.RequireStatus(t, resp, http.StatusNotFound)
	})

	t.Run("malformed id", func(t *testing.T) {
		resp := doInviteRequest(t, srv, session,
			"/api/practices/"+practiceID+"/staff/invitations/not-a-uuid/revoke", nil)
		defer resp.Body.Close()
		reqtest.RequireStatus(t, resp, http.StatusBadRequest)
	})

	// An Invitation that has already left pending is a 409 naming the
	// state it is in (staffinvitation.TransitionRevoke's refusal), and is
	// left exactly as it was.
	conflicts := []struct {
		name    string
		address string
		settle  string
		want    string
	}{
		{"already revoked", "twice@example.com",
			`UPDATE practice_invitations SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`,
			"This invitation has been revoked, so you cannot revoke it."},
		{"already accepted", "joined@example.com",
			`UPDATE practice_invitations SET status = 'accepted', accepted_staff_id = $2, accepted_at = now() WHERE id = $1`,
			"This invitation has been accepted, so you cannot revoke it."},
	}
	for _, c := range conflicts {
		t.Run(c.name, func(t *testing.T) {
			invitationID := seedInvitation(t, db, practiceID, ownerID, c.address, "{doula}", employeeType, time.Now().Add(time.Hour))
			if _, err := db.Admin.ExecContext(t.Context(), c.settle, invitationID, ownerID); err != nil {
				t.Fatalf("settle invitation: %v", err)
			}
			resp := doInviteRequest(t, srv, session,
				"/api/practices/"+practiceID+"/staff/invitations/"+invitationID+"/revoke", nil)
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, http.StatusConflict)
			if got := apierrtest.Decode(t, resp).Message; got != c.want {
				t.Fatalf("message = %q, want %q", got, c.want)
			}
		})
	}
}

// TestRevokeInvitationHandler_WithdrawsALapsedInvitation proves an
// Invitation past its expiry can still be withdrawn: it is still pending
// in the column, still holds its address's slot, and withdrawing it is
// one of the two things the Staff screen offers for it.
func TestRevokeInvitationHandler_WithdrawsALapsedInvitation(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-revokes-lapsed"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)
	invitationID := seedInvitation(t, db, practiceID, ownerID, "lapsed@example.com", "{doula}", employeeType, time.Now().Add(-time.Hour))

	revokeAsOwner(t, db, ownerUID, practiceID, invitationID)

	if status := testdb.Scalar[string](t, db.Admin, `SELECT status::text FROM practice_invitations WHERE id = $1`, invitationID); status != statusRevoked {
		t.Fatalf("status = %q, want revoked", status)
	}
}

// invitationActivity is one Staff Invitation activity row, as a test
// reads it back around RLS.
type invitationActivity struct {
	action, actor, invitationID string
	at                          time.Time
}

// readInvitationActivity returns practiceID's Staff Invitation activity
// rows, oldest first.
func readInvitationActivity(t *testing.T, db *testdb.DB, practiceID string) []invitationActivity {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(),
		`SELECT action, actor_staff_id, diff->>'invitationId', created_at FROM activity
		  WHERE practice_id = $1 AND subject_kind = 'practice' AND action LIKE 'staff_invit%'
		  ORDER BY created_at, id`, practiceID)
	if err != nil {
		t.Fatalf("read invitation activity: %v", err)
	}
	defer rows.Close()
	var out []invitationActivity
	for rows.Next() {
		var a invitationActivity
		if err := rows.Scan(&a.action, &a.actor, &a.invitationID, &a.at); err != nil {
			t.Fatalf("scan invitation activity: %v", err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate invitation activity: %v", err)
	}
	return out
}

func TestRevokeInvitationHandler_RequiresConfirmation(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-forgets-to-confirm-revoke"
	ownerID, practiceID := seedOwnerMembership(t, db, ownerUID)
	invitationID := seedInvitation(t, db, practiceID, ownerID, "unconfirmed@example.com", "{doula}", employeeType, time.Now().Add(time.Hour))

	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()

	reqtest.ExpectStatus(t, http.MethodPost, srv.URL+"/api/practices/"+practiceID+"/staff/invitations/"+invitationID+"/revoke", http.StatusBadRequest, reqtest.Session(session))

	status := testdb.Scalar[string](t, db.Admin, `SELECT status::text FROM practice_invitations WHERE id = $1`, invitationID)
	if status != statusPending {
		t.Fatalf("status = %q, want the unconfirmed request to have revoked nothing", status)
	}
}

func TestRevokeInvitationHandler_NonOwnerForbidden(t *testing.T) {
	db := testdb.New(t)
	const doulaUID = "doula-revokes"
	practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, doulaUID, []string{doulaRole}, employeeType)
	invitationID := seedInvitation(t, db, practiceID, staffID, "safe@example.com", "{doula}", employeeType, time.Now().Add(time.Hour))

	srv, session, _ := newInviteServer(t, db, doulaUID)
	defer srv.Close()

	resp := doInviteRequest(t, srv, session,
		"/api/practices/"+practiceID+"/staff/invitations/"+invitationID+"/revoke", nil)
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusForbidden)
}

// revokeAsOwner withdraws invitationID as the Owner signed in as
// ownerUID, and requires it to succeed.
func revokeAsOwner(t *testing.T, db *testdb.DB, ownerUID, practiceID, invitationID string) {
	t.Helper()
	srv, session, _ := newInviteServer(t, db, ownerUID)
	defer srv.Close()
	resp := doInviteRequest(t, srv, session,
		"/api/practices/"+practiceID+"/staff/invitations/"+invitationID+"/revoke", nil)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNoContent)
}
