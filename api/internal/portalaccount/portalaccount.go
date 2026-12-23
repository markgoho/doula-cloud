// Package portalaccount mints the identifier a Portal Account is known
// by, per ADR-0026's "The Portal Account becomes a table": DoulaCloud
// issues this identity itself now that a Client has no Identity Platform
// account behind her, and the identifier is what portal_accounts.identifier
// and client_portal_users.identity_uid both hold.
package portalaccount

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/google/uuid"

	"doula-cloud/api/internal/pgerr"
)

// Prefix marks an identifier as one DoulaCloud minted itself, never one
// Identity Platform issued. It is the namespace the ADR names as the
// sanctioned way to tell the two populations' identity_uid values apart
// -- not a hint read alongside the value, but the value's own proof of
// which issuer made it.
//
// The claim that it cannot collide with an Identity Platform uid is
// total, not probable: Identity Platform documents its auto-generated
// uids as 28 characters drawn from [A-Za-z0-9] only
// (https://cloud.google.com/identity-platform/docs/reference/rest/v1/UserInfo),
// and this codebase never calls CreateUser with a custom uid of its own
// -- so every Identity Platform uid this product ever sees is drawn from
// that alphabet. Prefix contains "_", a character outside it, so no
// string built from Prefix can ever equal one.
const Prefix = "portal_"

// NewIdentifier mints a fresh Portal Account identifier: Prefix followed
// by a random UUID. Called once, at accept time -- the one place a
// Portal Account comes into being (ADR-0026: "the invitation *is* the
// first magic link").
func NewIdentifier() string {
	return Prefix + uuid.NewString()
}

// Create makes the Portal Account identifier with address as its sign-in
// address, and reports taken when another account already has it. It sets
// app.current_identity_uid to identifier, which the table's INSERT policy
// asks for. The SAVEPOINT is what lets the caller keep querying after taken:
// Postgres aborts a whole transaction on a unique violation nobody rolls back.
func Create(ctx context.Context, tx *sql.Tx, identifier, address string) (taken bool, err error) {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, identifier); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("portalaccount: set identity: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SAVEPOINT portal_account_insert`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("portalaccount: savepoint: %w", err)
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO portal_accounts (identifier, sign_in_address) VALUES ($1, $2)`, identifier, address)
	settle := `RELEASE SAVEPOINT portal_account_insert`
	if err != nil {
		if !pgerr.IsUniqueViolationOn(err, "portal_accounts_sign_in_address") {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("portalaccount: insert: %w", err)
		}
		taken, settle = true, `ROLLBACK TO SAVEPOINT portal_account_insert`
	}
	if _, err := tx.ExecContext(ctx, settle); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("portalaccount: settle: %w", err)
	}
	return taken, nil
}
