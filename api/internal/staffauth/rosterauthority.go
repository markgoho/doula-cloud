package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"doula-cloud/api/internal/apierr"
)

// requireRosterAuthority is ADR-0006's target rule (#4250), the half of the
// roster's gate that OwnerAndAdmin at the mount cannot state: only an Owner
// acts on a person or an Invitation that holds the Owner role, or gives that
// role to one. roleSets are the roles the target holds now, read under the
// caller's own row lock, and the roles the request would leave it with. It
// writes the 403 itself.
func requireRosterAuthority(w http.ResponseWriter, actor Reader, roleSets ...[]string) (ok bool) {
	if actor.IsOwner() || !slices.ContainsFunc(roleSets, func(roles []string) bool { return slices.Contains(roles, roleOwner) }) {
		return true
	}
	apierr.WriteError(w, msgOwnerOnlyRefused, http.StatusForbidden)
	return false
}

// LockRoster makes the Membership edits and removals at one Practice, and the
// approvals that start work there, take turns, on the Practice's row, and returns the caller's Reader as the one
// before left it. Two Owners who take the role off each other, or each off
// themselves, at one moment would otherwise each see the other as the Owner
// who stays, and one who has just lost the role could put it back. An
// approval takes it before it writes a row that points at a person: a login's
// deletion holds the Practice before it redacts that person, so taking them the
// other way round deadlocks (#4413). It writes the 403 for a caller who no longer holds Owner or Admin.
func LockRoster(w http.ResponseWriter, r *http.Request, c Call) (Reader, bool) {
	actor, err := lockedActor(r.Context(), c)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return Reader{}, false
	}
	if !actor.IsOwnerOrAdmin() {
		apierr.WriteError(w, msgOwnerOrAdminRefused, http.StatusForbidden)
		return Reader{}, false
	}
	return actor, true
}

// lockRosterAt is the roster lock itself: every act that can take the Owner
// role away from a Practice holds it before it asks who else is an Owner.
func lockRosterAt(ctx context.Context, tx *sql.Tx, practiceID string) error {
	var locked bool
	// FOR NO KEY UPDATE, as ConsumeCredit takes it: it does not wait for the
	// share lock every foreign key to the Practice holds. The row is read
	// back because a lock that row-level security hides locks nothing.
	if err := tx.QueryRowContext(ctx, `SELECT true FROM practices WHERE id = $1 FOR NO KEY UPDATE`, practiceID).Scan(&locked); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: lock the roster: %w", err)
	}
	return nil
}

func lockedActor(ctx context.Context, c Call) (Reader, error) {
	if err := lockRosterAt(ctx, c.Tx, c.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reader{}, err
	}
	var roles string
	err := c.Tx.QueryRowContext(ctx,
		`SELECT array_to_string(roles, ',') FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
		c.PracticeID, c.StaffID,
	).Scan(&roles)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reader{}, fmt.Errorf("staffauth: read the caller's roles again: %w", err)
	}
	return NewReader(c.StaffID, splitRoles(roles), c.Reader.EmploymentType()), nil
}
