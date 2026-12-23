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

// lockRoster makes the Membership edits and removals at one Practice take
// turns, on the Practice's row, and returns the caller's Reader as the one
// before left it. Two Owners who take the role off each other, or each off
// themselves, at one moment would otherwise each see the other as the Owner
// who stays, and one who has just lost the role could put it back. It
// writes the 403 for a caller who no longer holds Owner or Admin.
func lockRoster(w http.ResponseWriter, r *http.Request, c Call) (Reader, bool) {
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

func lockedActor(ctx context.Context, c Call) (Reader, error) {
	// FOR NO KEY UPDATE, as ConsumeCredit takes it: it does not wait for the
	// share lock every foreign key to the Practice holds.
	if _, err := c.Tx.ExecContext(ctx, `SELECT 1 FROM practices WHERE id = $1 FOR NO KEY UPDATE`, c.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reader{}, fmt.Errorf("staffauth: lock the roster: %w", err)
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
