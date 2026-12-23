package staffauth

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/staffinvitation"
	"doula-cloud/api/internal/staffinvite"
	"doula-cloud/api/internal/tasknudge"
)

// InvitationLifetime is how long a Staff Invitation stays acceptable
// after it is sent -- 7 days, the default #226 chose and ADR-0008
// records. A re-invite restarts it rather than extending the old one.
const InvitationLifetime = 7 * 24 * time.Hour

// InviteRequest is the body of a Staff invitation: the address to invite,
// and the Membership the invitee gets when she accepts. Roles and
// employment type ride the Invitation rather than arriving in a later
// PATCH, which is what abolishes the zero-role membership RA-G8 found
// (#266). There is no name field: ADR-0008's practice_invitations has no
// name column, and the invitee types her own name at accept -- the
// Practice does not get to name her.
type InviteRequest struct {
	Email          string   `json:"email"`
	Roles          []string `json:"roles"`
	EmploymentType string   `json:"employmentType"`
}

// InviteResponse identifies the Invitation. It deliberately does not
// carry the token: the token is mailed to the invited address and
// nowhere else (#316), so an Owner cannot hand herself a link that
// bypasses proving control of that mailbox.
type InviteResponse struct {
	InvitationID string `json:"invitationId"`
	ExpiresAt    string `json:"expiresAt"`
}

// validEmploymentTypes is the employment_type enum from
// 00030_employment_attachment_offer.sql, mirrored here so a request can
// be rejected before it reaches Postgres -- the same reason validRoles
// exists.
var validEmploymentTypes = map[string]bool{"employee": true, "contractor": true}

// InviteHandler lets an Owner or an Admin invite someone to join the Practice
// with a named Membership. It inserts a practice_invitations row and no
// staff row: no person exists here until the invitee proves control of
// the invited address by accepting (#226), which is what keeps a failed
// acceptance from leaving a member behind who can never sign in (#291).
// The token is minted here, stored as a digest, and handed to
// staffinvite.Queue in this same transaction so the only place it is
// readable in the clear is the outbox row the mailer reads.
//
// enq is ADR-0013's Cloud Tasks nudge, registered rather than fired for
// the reason portalinvite.InviteHandler gives: Middleware's commit --
// which decides whether the queued outbox row survives at all -- runs
// after this handler has returned. suppressed is mailsuppress.Active,
// handed in rather than imported directly: mailsuppress.Mount takes a
// *GatedRouter, so this package importing mailsuppress back would cycle
// -- the same reason WriteRouter (mount.go) exists. Must be mounted
// behind staffauth.Middleware.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func InviteHandler(enq tasknudge.Enqueuer, suppressed SuppressionChecker) apierr.Endpoint[InviteResponse] {
	return apierr.Bind[InviteResponse](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID

		var req InviteRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		address := NormalizeAddress(req.Email)
		if address == "" {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "email is required",
				map[string]string{fieldEmail: MsgInviteAddressNeeded})
			return
		}
		invited, ok := parseMembership(w, req.Roles, req.EmploymentType)
		if !ok {
			return
		}

		if !requireRosterAuthority(w, c.Reader, invited.roles) {
			return
		}

		// A suppressed address (ADR-0029) is refused here, before any row
		// exists, rather than left to staff_invite_outbox's send-time
		// guard: without this the response is a false success and the
		// dead letter is the only place the truth ever shows up (#861).
		// Unlike #789's Client portal invite, this address is typed into
		// the request body rather than read off a stored record, so the
		// refusal takes the same field-validation shape the empty-address
		// check just above it does -- a 400 naming the email field --
		// rather than #789's stored-record 409.
		blocked, err := suppressed(r.Context(), tx, address)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if blocked {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldEmail, MsgAddressBlocked)
			return
		}

		resp, offers, status, msg, details := invite(r.Context(), tx, practiceID, c.Reader, address, invited)
		if len(offers) > 0 {
			writeOpenOffers(w, offers, actTakeDoulaRole, fieldRoles)
			return
		}
		if status != http.StatusCreated && status != http.StatusOK {
			apierr.Write(w, status, apierr.CodeForStatus(status), msg, details)
			return
		}
		tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.StaffInvite))

		apierr.WriteJSON(w, status, resp)
	})).Also(reflect.TypeFor[OpenOfferResponse]())
}

// invite creates the Invitation, or -- if this address already has a
// pending one at this Practice -- rotates it: a fresh token, a fresh
// expiry, and the roles/employment type the Owner just typed, which may
// differ from the first attempt. Rotating rather than inserting is what
// practice_invitations_one_pending (00039) enforces, so two concurrent
// invites to one address cannot both win.
//
// It answers the open Offers, and leaves the Invitation as it was, when the
// rotation would take the Doula role off an Invitation that carries them. The
// write comes first because it is what waits for an Offer being sent to the
// same address, and the savepoint takes it back.
func invite(ctx context.Context, tx *sql.Tx, practiceID string, actor Reader, address string, invited membership) (InviteResponse, []OpenOffer, int, string, map[string]string) {
	alreadyMember, err := AddressHoldsMembership(ctx, tx, practiceID, address)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InviteResponse{}, nil, http.StatusInternalServerError, apierr.MsgInternalError, nil
	}
	if alreadyMember {
		// The refusal names the field it is about (#488): the Owner typed
		// this address into one control, and the summary entry has to be
		// able to send her back to it.
		return InviteResponse{}, nil, http.StatusConflict, MsgMembershipAlreadyHeld + ".",
			map[string]string{fieldEmail: MsgMembershipAlreadyHeld}
	}

	if _, err := tx.ExecContext(ctx, `SAVEPOINT staff_invite`); err != nil {
		// coverage:ignore reason: savepoint failure, not exercised by unit tests
		return InviteResponse{}, nil, http.StatusInternalServerError, apierr.MsgInternalError, nil
	}
	invitationID, token, expiresAt, rotating, err := MintInvitation(ctx, tx, practiceID, actor, address, invited.rolesLiteral, invited.employmentType)
	if errors.Is(err, ErrInvitedAsOwner) {
		return InviteResponse{}, nil, http.StatusForbidden, MsgInvitedAsOwner, map[string]string{fieldEmail: MsgInvitedAsOwner}
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InviteResponse{}, nil, http.StatusInternalServerError, apierr.MsgInternalError, nil
	}
	if rotating && !slices.Contains(invited.roles, roleDoula) {
		offers, err := openOffers(ctx, tx, practiceID, invitationID)
		if err == nil && len(offers) > 0 {
			_, err = tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT staff_invite`)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return InviteResponse{}, nil, http.StatusInternalServerError, apierr.MsgInternalError, nil
		}
		if len(offers) > 0 {
			return InviteResponse{}, offers, http.StatusConflict, "", nil
		}
	}
	status := http.StatusCreated
	if rotating {
		status = http.StatusOK
	}

	if err := staffinvite.Queue(ctx, tx, invitationID, token); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InviteResponse{}, nil, http.StatusInternalServerError, apierr.MsgInternalError, nil
	}

	return InviteResponse{InvitationID: invitationID, ExpiresAt: expiresAt.UTC().Format(time.RFC3339)}, nil, status, "", nil
}

// ErrInvitedAsOwner is MintInvitation's refusal to rewrite an Owner's
// Invitation for somebody who is not an Owner.
var ErrInvitedAsOwner = errors.New("staffauth: address holds a pending invitation as owner")

// MsgInvitedAsOwner is what both of MintInvitation's callers answer
// ErrInvitedAsOwner with.
const MsgInvitedAsOwner = "This address already has an invitation as an Owner. Ask an owner of this Practice to change it."

// MintInvitation upserts the pending practice_invitations row for address
// at practiceID and returns its id together with the plaintext token --
// the only moment that token exists outside a digest, so the caller must
// hand it straight to whichever outbox is going to mail it. rotated
// reports whether a pending Invitation was already there and was
// refreshed rather than created, which is the difference between a 201
// and a 200 at the invite endpoint.
//
// Exported because the Offer flow (#317) mints the same Invitation for
// its email-target path -- one link that both joins the Practice and
// opens the Offer, ADR-0008 -- but queues its own Notification rather
// than the Staff invitation's, so it needs the upsert without
// staffinvite.Queue attached to it.
//
// The insert is the whole write, whichever move it turns out to be:
// meeting an open Invitation on practice_invitations_one_pending turns it
// into staffinvitation.TransitionReinvite, whose Requires (pending or
// lapsed) is exactly that index's status = 'pending' predicate. xmax = 0
// on the returned row is Postgres's own answer to which it was -- zero
// for a row this statement inserted, this transaction's id for one it
// updated -- so there is no separate read for a concurrent invite to
// slip between.
//
// A re-invite rewrites the token, the expiry and the Membership it
// offers, never invited_by or created_at: those say who first invited
// this address and when. Who sent it again, and when, is the
// TransitionReinvite activity row recorded below.
//
// It answers ErrInvitedAsOwner, and writes nothing, when actor is not an
// Owner and the pending Invitation offers the Owner role:
// requireRosterAuthority's rule, in the write's own WHERE because the row
// it is about is only found, and locked, by the conflict.
func MintInvitation(ctx context.Context, tx *sql.Tx, practiceID string, actor Reader, address, rolesLiteral, employmentType string) (invitationID, token string, expiresAt time.Time, rotated bool, err error) {
	token = uuid.NewString()
	// created_at and expires_at are one instant from clock.Now(ctx)
	// (#1992), rather than created_at left to the column's DEFAULT now():
	// the row's start and its lapse are read on the same clock
	// listPendingInvitations and acceptInvite read.
	mintedAt := clock.Now(ctx)
	expiresAt = mintedAt.Add(InvitationLifetime)
	var inserted bool
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO practice_invitations
		     (practice_id, address, roles, employment_type, token_digest, invited_by, expires_at, created_at)
		 VALUES ($1, $2, $3::practice_role[], $4::employment_type, $5, $6, $7, $8)
		 ON CONFLICT (practice_id, lower(address)) WHERE status = 'pending'
		 DO UPDATE SET roles = $3::practice_role[], employment_type = $4::employment_type,
		               token_digest = $5, expires_at = $7
		 WHERE $9 OR NOT ('owner' = ANY(practice_invitations.roles))
		 RETURNING id, xmax = 0`,
		practiceID, address, rolesLiteral, employmentType, TokenDigest(token), actor.staffID, expiresAt, mintedAt, actor.IsOwner(),
	).Scan(&invitationID, &inserted); errors.Is(err, sql.ErrNoRows) {
		return "", "", time.Time{}, false, ErrInvitedAsOwner
	} else if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", time.Time{}, false, fmt.Errorf("staffauth: mint invitation: %w", err)
	}
	rotated = !inserted

	move := staffinvitation.TransitionInvite
	if rotated {
		move = staffinvitation.TransitionReinvite
	}
	if err := staffinvitation.Record(ctx, tx, move, practiceID, actor.staffID, mintedAt, staffinvitation.Diff{
		InvitationID:   invitationID,
		Roles:          splitRoles(strings.Trim(rolesLiteral, "{}")),
		EmploymentType: employmentType,
		ExpiresAt:      expiresAt,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", time.Time{}, false, fmt.Errorf("staffauth: record invitation: %w", err)
	}
	return invitationID, token, expiresAt, rotated, nil
}

// AddressHoldsMembership reports whether any staff row carrying address
// already holds a membership at practiceID. It matches on the address
// rather than on a resolved staff id on purpose: staff.email is not
// unique, so the same person signing in through a second identity
// provider would otherwise be invited afresh, accept, and land a second
// membership row on one address -- the two-rows-on-one-email shape LV-G8
// (#291) found on the roster.
func AddressHoldsMembership(ctx context.Context, tx *sql.Tx, practiceID, address string) (bool, error) {
	var exists bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM practice_memberships pm
			JOIN staff s ON s.id = pm.staff_id
			WHERE pm.practice_id = $1 AND lower(s.email) = $2
		)`,
		practiceID, address,
	).Scan(&exists)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return false, fmt.Errorf("staffauth: check address membership: %w", err)
	}
	return exists, nil
}

// UpdateInvitationResponse confirms what the Invitation offers after the
// change.
type UpdateInvitationResponse struct {
	InvitationID   string   `json:"invitationId"`
	Roles          []string `json:"roles"`
	EmploymentType string   `json:"employmentType"`
}

// UpdateInvitationHandler lets an Owner or an Admin change the roles and
// employment type a pending Invitation offers (#3762), under the rules
// UpdateMembershipHandler applies to a person who has joined: the same
// request, the same parseMembership, the same mount gate and
// requireRosterAuthority. The token
// and the expiry stay as they are. The invitation email names neither
// half, and the accept screen reads both off the row, so the link already
// mailed opens the new offer. Must be mounted behind
// staffauth.Middleware.
func UpdateInvitationHandler() apierr.Endpoint[UpdateInvitationResponse] {
	return apierr.Bind[UpdateInvitationResponse](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		var req UpdateMembershipRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		next, ok := parseMembership(w, req.Roles, req.EmploymentType)
		if !ok {
			return
		}

		invitationID := c.ID("invitationId")
		ctx := r.Context()
		now := clock.Now(ctx)
		previous, ok := lockInvitation(w, r, c, staffinvitation.TransitionChange, now)
		if !ok {
			return
		}

		if !requireRosterAuthority(w, c.Reader, splitRoles(previous.roles), next.roles) {
			return
		}
		if endsDoulaRole(splitRoles(previous.roles), next.roles) &&
			!requireNoOpenOffer(w, r, c, invitationID, actTakeDoulaRole, fieldRoles) {
			return
		}

		if _, ok := dbtx.ExecRows(ctx, w, c.Tx,
			`UPDATE practice_invitations
			    SET roles = $1::practice_role[], employment_type = $2::employment_type
			  WHERE id = $3 AND practice_id = $4 AND status = 'pending'`,
			next.rolesLiteral, next.employmentType, invitationID, c.PracticeID,
		); !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}

		// One row per half that moved, as a Membership edit records it.
		var changes []staffinvitation.ChangeDiff
		if !sameRoles(splitRoles(previous.roles), next.roles) {
			changes = append(changes, staffinvitation.ChangeDiff{InvitationID: invitationID,
				Roles: staffinvitation.FromTo{From: previous.roles, To: strings.Join(next.roles, ",")}})
		}
		if previous.employmentType != next.employmentType {
			changes = append(changes, staffinvitation.ChangeDiff{InvitationID: invitationID,
				EmploymentType: staffinvitation.FromTo{From: previous.employmentType, To: next.employmentType}})
		}
		for _, change := range changes {
			if err := staffinvitation.RecordChange(ctx, c.Tx, c.PracticeID, c.StaffID, now, change); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		apierr.WriteJSON(w, http.StatusOK, UpdateInvitationResponse{InvitationID: invitationID, Roles: next.roles, EmploymentType: next.employmentType})
	}, PathID("invitation", "invitationId"))).Also(reflect.TypeFor[OpenOfferResponse]())
}

// lockInvitation reads the Invitation the request names, at the caller's
// Practice, and checks that move may start from the state it is in,
// writing the 404 or the 409 itself. The row is locked, so an acceptance
// racing the caller's write waits for it and then judges the row as that
// write left it, rather than overwriting it.
func lockInvitation(w http.ResponseWriter, r *http.Request, c Call, move staffinvitation.Transition, now time.Time) (invitation, bool) {
	var inv invitation
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT array_to_string(roles, ','), employment_type::text, status::text, expires_at
		   FROM practice_invitations
		  WHERE id = $1 AND practice_id = $2
		  FOR UPDATE`,
		c.ID("invitationId"), c.PracticeID,
	).Scan(&inv.roles, &inv.employmentType, &inv.status, &inv.expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "no invitation found at this practice", http.StatusNotFound)
		return invitation{}, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return invitation{}, false
	}
	if ok, refusal := move.Check(staffinvitation.StateOf(inv.status, inv.expiresAt, now)); !ok {
		apierr.WriteError(w, refusal, http.StatusConflict)
		return invitation{}, false
	}
	return inv, true
}

// RevokeInvitationHandler lets an Owner or an Admin withdraw a pending
// Invitation. The row is not deleted -- who was invited and when is part
// of the record, the same reasoning 00030 applies to the table as a whole
// -- so this flips status, records the actor and the moment on the row,
// and writes staffinvitation.TransitionRevoke's activity row. An
// Invitation already accepted or withdrawn is a 409 saying which. Must be
// mounted behind staffauth.Middleware.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func RevokeInvitationHandler() apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID
		actorStaffID := c.StaffID

		invitationID := c.ID("invitationId")
		ctx := r.Context()
		now := clock.Now(ctx)

		pending, ok := lockInvitation(w, r, c, staffinvitation.TransitionRevoke, now)
		if !ok || !requireRosterAuthority(w, c.Reader, splitRoles(pending.roles)) ||
			!requireNoOpenOffer(w, r, c, invitationID, actRevokeInvitation, "") {
			return
		}

		// status = 'pending' is TransitionRevoke's Requires (pending or
		// lapsed) as the column holds it; the row lock above means it
		// still holds here.
		if _, ok := dbtx.ExecRows(ctx, w, tx,
			`UPDATE practice_invitations
			    SET status = 'revoked', revoked_by = $1, revoked_at = $4
			  WHERE id = $2 AND practice_id = $3 AND status = 'pending'`,
			actorStaffID, invitationID, practiceID, now,
		); !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		if err := staffinvitation.Record(ctx, tx, staffinvitation.TransitionRevoke, practiceID, actorStaffID, now,
			staffinvitation.Diff{InvitationID: invitationID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.WriteHeader(http.StatusNoContent)
	}, PathID("invitation", "invitationId"), Confirmed())).Also(reflect.TypeFor[OpenOfferResponse]())
}

// NormalizeAddress is the one spelling of an email address this package
// stores and compares. Identity Platform does not promise to hand back
// the address in the case the Owner typed it, and accept has to decide
// whether the caller's verified address *is* the invited one -- so both
// ends go through here rather than comparing raw input.
func NormalizeAddress(address string) string {
	return strings.ToLower(strings.TrimSpace(address))
}

// TokenDigest is the stored form of an Invitation token: SHA-256, hex,
// following 00028_sessions.sql's precedent. A leaked read of
// practice_invitations hands nobody a usable credential.
func TokenDigest(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
