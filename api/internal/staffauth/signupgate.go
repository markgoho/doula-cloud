package staffauth

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/sessionmint"
)

// MsgSignupNotOpen is what signup answers an address the founder has not
// let onto the signup allowlist, while the signup gate is closed (#1790). The signup
// screen switches on apierr.CodeSignupNotOpen and shows its own screen,
// so this sentence is for a caller reading the API, and for the screen's
// fallback if it ever meets the refusal without the code.
const MsgSignupNotOpen = "DoulaCloud opens in January 2027. Until then, only a Practice we have let in can sign up."

// signupNotOpen is signup's refusal of an address signupAdmits says no to.
func signupNotOpen() *sessionmint.Refusal {
	return &sessionmint.Refusal{Status: http.StatusForbidden, Code: apierr.CodeSignupNotOpen, Message: MsgSignupNotOpen}
}

// signupAdmits answers whether address may create a Practice: yes while
// the signup gate is open (opened in ops, #2485), and otherwise only if
// the founder has added it to the allowlist (in ops, #2484). address is already in NormalizeAddress's spelling,
// which is the spelling 00125 stores, so the match is case-insensitive.
//
// It reads through signup_admits (00193), a yes-or-no question about one
// address, because signup runs for any verified identity and a policy it
// could satisfy would hand every caller the whole list.
func signupAdmits(ctx context.Context, tx *sql.Tx, address string) (bool, error) {
	var admitted bool
	if err := tx.QueryRowContext(ctx, `SELECT signup_admits($1)`, address).Scan(&admitted); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("staffauth: ask signup_admits: %w", err)
	}
	return admitted, nil
}

// LooksLikeAddress is GOV.UK's own email-address rule, no more: an "@"
// with something either side. Anything stricter refuses addresses that
// really deliver. One copy for both populations: clientauth's address
// change reads it, and so does ops's signup allowlist add (#2484).
func LooksLikeAddress(address string) bool {
	at := strings.Index(address, "@")
	return at > 0 && at < len(address)-1
}
