package idempotency

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"doula-cloud/api/internal/pgerr"
)

// inFlightWait is how long a duplicate waits for the request that holds
// its key. It holds one of the instance's few pool connections
// (dbpool.APIPerInstance) while it does, so the wait is short.
var inFlightWait = 3 * time.Second

// inFlightRetryAfter is the Retry-After of a duplicate that stopped
// waiting, in seconds.
const inFlightRetryAfter = "2"

var errInFlight = errors.New("idempotency: a request with this key is still running")

// claim makes this request the only one running under key in sc until its
// transaction ends (#4198), waiting up to inFlightWait for another that is.
// It returns errInFlight when the wait runs out; tx is then aborted.
//
// The claim is a transaction-scoped advisory lock, so whatever ends the
// request ends the claim: the commit that stores its answer, a rollback, or
// a lost connection. It is not a row in idempotency_keys, because that
// row's foreign key would hold a share lock on the Practice for the whole
// request, against every act that takes the Practice FOR UPDATE
// (billing.PostPurchaseHandler).
//
// lookup must run after this, in a statement of its own, to see what the
// request before it committed.
func claim(ctx context.Context, tx *sql.Tx, key string, sc scope) error {
	lock := strings.Join([]string{"idempotency", sc.practiceID, sc.staffID.String, sc.clientID.String, key}, "|")

	var claimed bool
	if err := tx.QueryRowContext(ctx, `SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))`, lock).Scan(&claimed); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("idempotency: claim key: %w", err)
	}
	if claimed {
		return nil
	}

	if _, err := tx.ExecContext(ctx, `SELECT set_config('lock_timeout', $1, true)`, strconv.FormatInt(inFlightWait.Milliseconds(), 10)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("idempotency: bound the wait for key: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, lock); err != nil {
		if pgerr.IsLockTimeout(err) {
			return errInFlight
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("idempotency: wait for key: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SET LOCAL lock_timeout TO DEFAULT`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("idempotency: end the bound on waiting: %w", err)
	}
	return nil
}
