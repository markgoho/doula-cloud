package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/sessionmint"
)

// alreadyInAPractice refuses an identity that holds a Membership. The
// Bearer route tells it to sign in; the cookie route's caller is signed in
// already, and its own code lets the screen offer the Practice (#3404).
func alreadyInAPractice(isSignedIn bool) *sessionmint.Refusal {
	if isSignedIn {
		return &sessionmint.Refusal{Status: http.StatusConflict, Code: apierr.CodeAlreadyInAPractice, Message: MsgYouBelongToAPractice}
	}
	return &sessionmint.Refusal{Status: http.StatusConflict, Message: MsgAlreadyBelongsToPractice}
}

// heldStaff is the Staff row a signup found for its identity: none, one
// with no Practice, or one that works somewhere already (#4864).
type heldStaff struct {
	id            string
	workState     string
	found         bool
	practiceCount int
}

// existingStaff reports what the verified identity already holds, for
// signup's three-way branch (#745), and a refusal when signup must stop --
// because an ID token's caller already belongs to a Practice, because a
// signed-in caller's Practices are not the number the form was opened on
// (shownCount), or because the lookup itself failed.
//
// Membership count, not the staff row alone, is what separates "resume
// this signup" from "you are already somewhere": a staff row with no
// Membership is exactly the person this ticket is about -- a signup that
// half-landed, or a Staff member whose last Membership was removed --
// and both of them are starting a Practice, not repeating one.
//
// holdOwnRow's lock comes before the count, so two presses at once run one
// after the other and the second counts the Practice the first made.
func existingStaff(ctx context.Context, tx *sql.Tx, identityUID string, isSignedIn bool, shownCount int) (heldStaff, *sessionmint.Refusal) {
	held := heldStaff{found: true}
	err := tx.QueryRowContext(ctx,
		`SELECT id, work_state FROM staff WHERE identity_uid = $1`, identityUID,
	).Scan(&held.id, &held.workState)
	if errors.Is(err, sql.ErrNoRows) {
		return heldStaff{}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return heldStaff{}, &sessionmint.Refusal{Status: http.StatusInternalServerError, Message: apierr.MsgInternalError}
	}

	isHeld, err := holdOwnRow(ctx, tx, held.id)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return heldStaff{}, &sessionmint.Refusal{Status: http.StatusInternalServerError, Message: apierr.MsgInternalError}
	}
	if !isHeld {
		return heldStaff{}, &sessionmint.Refusal{Status: http.StatusNotFound, Message: MsgNoMatchingStaffAccount}
	}

	memberships, err := listMemberships(ctx, tx, held.id)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return heldStaff{}, &sessionmint.Refusal{Status: http.StatusInternalServerError, Message: apierr.MsgInternalError}
	}
	held.practiceCount = len(memberships)
	if !isSignedIn {
		shownCount = 0
	}
	if held.practiceCount != shownCount {
		return heldStaff{}, alreadyInAPractice(isSignedIn)
	}
	return held, nil
}

// recordSignupPerson writes what this form said about the person: a
// first work-state assertion for a staff row the request created, and
// for one it resumed, the name and work state she has just given as
// current answers rather than a repeat of what the row already held.
// A first assertion and a correction are different facts about the same
// person -- see RecordWorkStateChange's own comment on why they are two
// functions -- and only the second has a previous value to move from.
//
// The resumed path moves the stored work state in the same breath as the
// event, the way UpdateWorkStateHandler does, so the column and the event
// log cannot disagree about where she says she works.
//
// Her email is the one field this deliberately does not take. It is the
// address she authenticated with, so it already matches the staff row,
// and moving a Staff email is #613's own flow -- it has to move in
// Identity Platform too, which this endpoint cannot do.
//
// A person who works at another Practice is not asked who they are or where
// they work (#4864), so nothing is written: Your account is where both change.
func recordSignupPerson(ctx context.Context, tx *sql.Tx, staffID string, req SignupRequest, existing heldStaff) error {
	if existing.practiceCount > 0 {
		return nil
	}
	if !existing.found {
		if err := RecordNameStated(ctx, tx, staffID, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		return RecordFirstWorkStateAssertion(ctx, tx, staffID, req.WorkState, staffID)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE staff SET first_name = $1, last_name = $2, work_state = $3, work_state_reported_at = now() WHERE id = $4`,
		req.FirstName, req.LastName, req.WorkState, staffID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: move name and work state on resumed signup: %w", err)
	}
	if err := RecordNameChange(ctx, tx, staffID, staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	return RecordWorkStateChange(ctx, tx, staffID, existing.workState, req.WorkState, staffID)
}
