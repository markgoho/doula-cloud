package stackswitch

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/clearinghouse"
)

// ClearinghouseSeam returns next with the seam a spec scripts the
// clearinghouse Fake through mounted in front of it, or next itself with
// ClearinghouseVar unset. It refuses to start unless the stack's marks are
// present and the client is the Fake.
func ClearinghouseSeam(ctx context.Context, getenv func(string) string, db *sql.DB, client clearinghouse.Client, next http.Handler) (http.Handler, error) {
	switch getenv(ClearinghouseVar) {
	case "":
		return next, nil
	case "1":
	default:
		return nil, fmt.Errorf("stackswitch: %s must be 1 or unset, not %q", ClearinghouseVar, getenv(ClearinghouseVar))
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return nil, err
	}
	fake, ok := client.(*clearinghouse.Fake)
	if !ok {
		return nil, fmt.Errorf("%w: %s is set but the clearinghouse is not the fake", ErrNotTheStack, ClearinghouseVar)
	}
	mux := http.NewServeMux()
	mux.Handle(clearinghouse.SeamPrefix, clearinghouse.Seam(fake))
	mux.Handle("/", next)
	return mux, nil
}
