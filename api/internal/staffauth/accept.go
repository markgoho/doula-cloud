package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/sessionmint"
	"doula-cloud/api/internal/staffinvitation"
	"doula-cloud/api/internal/tasknudge"
)

// AcceptInviteRequest is the body of a Staff invitation acceptance: the
// token from the emailed link, and the name the invitee gives for
// herself. The name is asked for here rather than typed by the Owner at
// invite time because ADR-0008's practice_invitations carries no name
// column -- a person names herself. It is ignored when the caller
// already has a staff row, whose name is hers to change elsewhere.
type AcceptInviteRequest struct {
	InviteToken string `json:"inviteToken"`
	// FirstName and LastName are the two fields a Staff member's name is
	// asked in (#1537).
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
	// WorkState is the US state this person works from, as a USPS
	// two-letter abbreviation (#415). Like Name, it is asked for on the
	// form and ignored when the caller already has a staff row: a work
	// state is a fact about the person, so the Practice she joined first
	// already recorded it and this one inherits it. That inherited value
	// is not silent -- the roster prints it as self-reported, with the
	// date she last asserted it.
	WorkState string `json:"workState"`
}

// AcceptInviteResponse identifies the Practice the caller just joined and
// the staff row the acceptance resolved to -- new or pre-existing -- and
// what the Membership was written with, which the screen she lands on
// says back to her (#2239).
type AcceptInviteResponse struct {
	StaffID        string   `json:"staffId"`
	PracticeID     string   `json:"practiceId"`
	PracticeName   string   `json:"practiceName"`
	Roles          []string `json:"roles"`
	EmploymentType string   `json:"employmentType"`
}

// AcceptInviteHandler turns a pending Invitation into a Membership. It
// runs before any session exists, so it reads a Bearer ID token through
// authn.BeginBootstrap, and the verified address on that token is the
// whole security of the flow: the Invitation is only acceptable by
// someone who can sign in as the address it was mailed to (#226). The
// caller's identity resolves to an existing staff row or creates one,
// and the Membership is written with the Invitation's own roles and
// employment type -- no zero-role membership, and no staff row created
// before someone proves she can sign in as it (#266, #291).
//
// accounts.SetEmailVerified is called on every successful acceptance
// (#613/#169): holding the invite token already proves control of the
// invited address -- inv.address must match the caller's verified email,
// checked below -- so re-proving it with a mailed verification link
// would be a second round-trip proving something already proven. No
// verification mail is ever queued on this path.
func AcceptInviteHandler(verifier authn.Verifier, accounts authn.AccountManager, db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[AcceptInviteResponse] {
	return apierr.Bind[AcceptInviteResponse](authn.BootstrapHandler(verifier, db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, verified authn.VerifiedToken) {
		var req AcceptInviteRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		req.InviteToken = strings.TrimSpace(req.InviteToken)
		req.WorkState = strings.TrimSpace(req.WorkState)
		if req.InviteToken == "" {
			apierr.WriteError(w, "The invite link isn't complete", http.StatusBadRequest)
			return
		}

		step := func(ctx context.Context, tx *sql.Tx) (sessionmint.Result, error) {
			resp, status, code, msg, details := acceptInvite(ctx, tx, verified, req)
			if status != http.StatusOK {
				// Every refusal rolls back, a lapsed Invitation's 410
				// included: expiry is derived, never written, so a refused
				// acceptance leaves nothing behind.
				return sessionmint.Result{Refusal: &sessionmint.Refusal{
					Status: status, Code: code, Message: msg, Details: details,
				}}, nil
			}

			// Confirmed above: holding this Invitation's token already
			// proves mailbox control. Done before the mint, on the same
			// "external side effect that fails rolls everything back"
			// reasoning as the mint itself -- a joined Membership sitting
			// behind an account Identity Platform still calls unverified
			// would leave #606's MFA gate with nothing to enroll against.
			if err := accounts.SetEmailVerified(ctx, verified.UID); err != nil {
				return sessionmint.Result{}, fmt.Errorf("staffauth: set email verified: %w", err)
			}

			return sessionmint.Result{IdentityUID: verified.UID, Body: resp}, nil
		}

		sessionmint.Issue(w, r, tx, enq, sessionmint.Staff(verified), step, nil)
	}))
}

// invitation is one practice_invitations row, as the accept path reads
// it.
type invitation struct {
	id             string
	practiceID     string
	address        string
	roles          string
	employmentType string
	status         staffinvitation.Status
	expiresAt      time.Time
}

// msgInvitationUnusable is accept's answer to a token that opens no
// Invitation it may accept and is not merely lapsed: none, an accepted
// one, or a withdrawn one, deliberately alike.
const msgInvitationUnusable = "This invitation can't be found. It may have been accepted or taken back."

// MsgNoAddressToAcceptAnInvitation is what acceptInvite answers an
// invitee whose ID token carries no email claim: with no address there is
// nothing to compare against the invited one. It is the pair of
// MsgNoAddressToCreateAPractice (#614) -- one rule, two bootstrap paths,
// two sentences differing only in the step they name.
const MsgNoAddressToAcceptAnInvitation = "Your account has no confirmed email address, so it can't accept an invitation"

// refuseUnmatchedInvite answers an acceptance whose read or write matched
// no Invitation as an unusable link, and anything else as our failure.
func refuseUnmatchedInvite(err error) (AcceptInviteResponse, int, apierr.Code, string, map[string]string) {
	if errors.Is(err, sql.ErrNoRows) {
		return AcceptInviteResponse{}, http.StatusNotFound, apierr.CodeLinkUnusable, msgInvitationUnusable, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
}

// acceptInvite does the work in the order the RLS policies demand: look
// the Invitation up through practice_invitations_accept_lookup (00039)
// while no Practice context is set, resolve or create the staff row
// through staff_self_visibility/staff_self_insert (which only apply
// while app.current_practice_id is unset -- signup.go:116-121 documents
// the same ordering constraint), and only then set the Practice context
// the Membership insert and the Invitation update need.
func acceptInvite(ctx context.Context, tx *sql.Tx, verified authn.VerifiedToken, req AcceptInviteRequest) (AcceptInviteResponse, int, apierr.Code, string, map[string]string) {
	address := NormalizeAddress(verified.Email)
	if address == "" {
		return AcceptInviteResponse{}, http.StatusForbidden, "", MsgNoAddressToAcceptAnInvitation, nil
	}

	digest := TokenDigest(req.InviteToken)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.invite_token_digest', $1, true)`, digest); err != nil {
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, verified.UID); err != nil {
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	// One instant for the whole acceptance: the expiry judged below and
	// the accepted_at written at the end are the same moment.
	now := clock.Now(ctx)

	var inv invitation
	err := tx.QueryRowContext(ctx,
		`SELECT id, practice_id, address, array_to_string(roles, ','), employment_type::text, status::text, expires_at
		 FROM practice_invitations
		 WHERE token_digest = $1`,
		digest,
	).Scan(&inv.id, &inv.practiceID, &inv.address, &inv.roles, &inv.employmentType, &inv.status, &inv.expiresAt)
	if err != nil {
		return refuseUnmatchedInvite(err)
	}

	// TransitionAccept's own refusal sentence is not what this answers: an
	// accepted and a withdrawn Invitation read the same as none at all, and
	// only a lapsed one -- whose holder can usefully ask for another -- is
	// told apart. Expiry is never written down here: it is
	// staffinvitation.StateOf's to derive, the same way for the Owner's
	// Staff screen as for this link.
	state := staffinvitation.StateOf(inv.status, inv.expiresAt, now)
	acceptable, _ := staffinvitation.TransitionAccept.Check(state)
	if !acceptable && state != staffinvitation.StateExpired {
		return AcceptInviteResponse{}, http.StatusNotFound, apierr.CodeLinkUnusable, msgInvitationUnusable, nil
	}

	// An address mismatch is deliberately the same 403 whether the caller
	// signed in as the wrong person or is fishing with someone else's
	// link -- either way she is not the invitee.
	if NormalizeAddress(inv.address) != address {
		return AcceptInviteResponse{}, http.StatusForbidden, "", "This invitation was sent to a different email address", nil
	}

	if !acceptable {
		return AcceptInviteResponse{}, http.StatusGone, apierr.CodeLinkUnusable, "This invitation has expired. Ask for a new one.", nil
	}

	staffID, newWorkState, status, msg, details := resolveStaff(ctx, tx, verified, address, req.FirstName, req.LastName, req.WorkState)
	if status != http.StatusOK {
		return AcceptInviteResponse{}, status, "", msg, details
	}

	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, inv.practiceID); err != nil {
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	// A membership already at this Practice is a 409, not the 500 an
	// unhandled unique violation used to produce (#316). It is checked on
	// the address rather than on staffID alone because staff.email is not
	// unique: the same person arriving through a second identity provider
	// gets a second staff row, and only the address catches that.
	alreadyMember, err := AddressHoldsMembership(ctx, tx, inv.practiceID, address)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}
	if alreadyMember {
		return AcceptInviteResponse{}, http.StatusConflict, "", "You're already on this Practice's Staff", nil
	}

	// TransitionAccept's Requires, stated again where the row moves:
	// still pending, and still the token this caller presented. The read
	// above took no lock (practice_invitations_accept_lookup is SELECT-only,
	// and FOR UPDATE would need the practice-tier policy that was not yet
	// in force), so a withdrawal or a re-invite can commit between it and
	// here; this write then matches nothing, and the refusal rolls back the
	// whole acceptance instead of overwriting a revoked row with
	// 'accepted'. Expiry needs no second clause: it was judged at now, and
	// accepted_at is that same instant. It is the first write after the
	// read, so a withdrawal arriving later waits on this row's lock and
	// finds it accepted.
	//
	// What she joins with is what this write returns, not what the read
	// above saw: an Owner's change keeps the token (TransitionChange), so
	// one that commits in between still matches here.
	err = tx.QueryRowContext(ctx,
		`UPDATE practice_invitations
		    SET status = 'accepted', accepted_staff_id = $1, accepted_at = $3
		  WHERE id = $2 AND status = 'pending' AND token_digest = $4
		  RETURNING array_to_string(roles, ','), employment_type::text`,
		staffID, inv.id, now, digest,
	).Scan(&inv.roles, &inv.employmentType)
	if err != nil {
		return refuseUnmatchedInvite(err)
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
		 VALUES ($1, $2, $3::practice_role[], $4::employment_type)`,
		inv.practiceID, staffID, "{"+inv.roles+"}", inv.employmentType,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	if err := RecordMembershipEvent(ctx, tx, MembershipEvent{
		PracticeID:     inv.practiceID,
		StaffID:        staffID,
		Type:           activity.ActionMembershipJoined,
		Roles:          "{" + inv.roles + "}",
		EmploymentType: inv.employmentType,
		ActorStaffID:   staffID,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	if slices.Contains(splitRoles(inv.roles), roleOwner) {
		if err := endVouchedCodes(ctx, tx, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
		}
	}

	// #615's AC: a fresh Membership can make the new Staff member a sole
	// Owner (an invited co-founder), or can end an existing sole Owner's
	// status (a second Owner just arrived) -- reconcileOwnersAtPractice
	// covers both without this handler having to decide which applies.
	if err := reconcileOwnersAtPractice(ctx, tx, inv.practiceID, staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	// Only a person this acceptance created gets a work-state event: for
	// anyone else the fact predates this Practice, and re-recording it
	// here would read as her having asserted it again when she did not
	// (#415). Written after the Membership because
	// staff_work_state_events_practice_visibility (00043) admits a row
	// only for someone holding one at the current Practice.
	// newWorkState is non-empty exactly when resolveStaff created the row,
	// which is also when she stated her name here.
	if newWorkState != "" {
		if err := RecordNameStated(ctx, tx, staffID, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
		}
		if err := RecordFirstWorkStateAssertion(ctx, tx, staffID, newWorkState, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
		}
	}

	// An Offer mailed to this address (#317) named the Invitation, not a
	// staff row, because no staff row existed to name. Now one does, so
	// the Offer gets the id it was always going to have -- ADR-0008's
	// "staff_id stays NULL until the Invitation is accepted and the
	// accept handler back-fills it". Every Offer on the Invitation is
	// back-filled, not just an open one: a withdrawn or expired Offer is
	// part of the history she reads, and it should name her too.
	if _, err := tx.ExecContext(ctx,
		`UPDATE engagement_offers SET staff_id = $1 WHERE invitation_id = $2 AND staff_id IS NULL`,
		staffID, inv.id,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	var practiceName string
	if err := tx.QueryRowContext(ctx, `SELECT name FROM practices WHERE id = $1`, inv.practiceID).Scan(&practiceName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return AcceptInviteResponse{}, http.StatusInternalServerError, "", apierr.MsgInternalError, nil
	}

	return AcceptInviteResponse{
		StaffID:        staffID,
		PracticeID:     inv.practiceID,
		PracticeName:   practiceName,
		Roles:          splitRoles(inv.roles),
		EmploymentType: inv.employmentType,
	}, http.StatusOK, "", "", nil
}

// resolveStaff returns the staff row for the caller's verified identity,
// creating one if this is her first Practice. The second return is the
// normalized work state of a row it created, and empty for a row that
// already existed -- which is what tells the caller whether there is a
// first work-state assertion to record, and spares it re-normalizing
// what this function already validated. Must run before
// app.current_practice_id is set: both policies it depends on
// (staff_self_visibility, staff_self_insert) are scoped to that window.
func resolveStaff(ctx context.Context, tx *sql.Tx, verified authn.VerifiedToken, address, firstName, lastName, workState string) (string, string, int, string, map[string]string) {
	var staffID string
	err := tx.QueryRowContext(ctx, `SELECT id FROM staff WHERE identity_uid = $1`, verified.UID).Scan(&staffID)
	if err == nil {
		held, err := holdOwnRow(ctx, tx, staffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", "", http.StatusInternalServerError, apierr.MsgInternalError, nil
		}
		if !held {
			return "", "", http.StatusNotFound, MsgNoMatchingStaffAccount, nil
		}
		return staffID, "", http.StatusOK, "", nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", http.StatusInternalServerError, apierr.MsgInternalError, nil
	}

	// The refusals on this branch are the only ones acceptInvite can
	// answer that a person caused by filling in the form, so they are the
	// only ones that name a field (#488).
	firstName, lastName, nameDetails := normalizeNames(firstName, lastName)
	if nameDetails != nil {
		return "", "", http.StatusBadRequest, MsgNamesRequired, nameDetails
	}
	// Validated here rather than at the top of the handler because it is
	// required only on the branch that creates a person: someone already
	// Staff elsewhere keeps the work state she already asserted, and
	// rejecting her invitation over a field her form did not need would
	// be a wall in the middle of a flow.
	normalized, ok := NormalizeWorkState(workState)
	if !ok {
		return "", "", http.StatusBadRequest, MsgWorkStateRequired,
			map[string]string{fieldWorkState: MsgWorkStateNeeded}
	}
	// staff.email is the verified address, not anything the caller typed
	// -- it is what a later invitation to this Practice is matched
	// against, so it may not be self-asserted.
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO staff (identity_uid, first_name, last_name, email, work_state) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		verified.UID, firstName, lastName, address, normalized,
	).Scan(&staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", http.StatusInternalServerError, apierr.MsgInternalError, nil
	}
	return staffID, normalized, http.StatusOK, "", nil
}
