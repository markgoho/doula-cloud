// Package pgerr names the Postgres error conditions this codebase acts
// on, so a SQLSTATE code is written once rather than at every call site
// that has to tell "somebody already has this" apart from "the database
// broke".
//
// It exists because the same four lines had been copied five times over
// -- staffauth, plans, contracts, engagementrequest and portalinvite each
// carried an unexported isUniqueViolation, every one of them commented
// "mirroring" whichever package the author had copied it from. A chain of
// copies is what a Postgres detail with no home looks like: staffauth
// wrote the first, kept it unexported because nothing else needed it yet,
// and each package after that found the comment instead of the function.
//
// A leaf package on purpose -- it imports errors and pgconn and nothing
// of this codebase's own, so any package that touches the database can
// depend on it without a cycle.
package pgerr

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// uniqueViolation is Postgres's SQLSTATE for a unique constraint or index
// being violated: https://www.postgresql.org/docs/current/errcodes-appendix.html
const uniqueViolation = "23505"

const foreignKeyViolation = "23503"

// IsForeignKeyViolation reports whether err is a Postgres foreign-key
// violation -- the error an INSERT gets when the row it points at is missing.
func IsForeignKeyViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == foreignKeyViolation
}

const lockNotAvailable = "55P03"

// IsLockTimeout reports whether err is a statement that gave up waiting for
// a lock, under lock_timeout or NOWAIT.
func IsLockTimeout(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == lockNotAvailable
}

// IsUniqueViolation reports whether err is a Postgres unique violation --
// the error an INSERT gets when the row it is adding already exists.
//
// Callers use it to turn a race into an ordinary answer: a second signup
// on one address is a 409 rather than a 500, and a concurrent
// insert-if-absent is a retry rather than a failure.
func IsUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == uniqueViolation
}

// IsUniqueViolationOn reports whether err is a unique violation on one
// named constraint.
//
// The narrower question, for a statement that can collide on more than
// one index and means different things by each. #443's Practice Page
// upsert is the case: a conflict on the slug index is another Practice
// holding that address, which the caller retries with the next candidate,
// while a conflict on practice_id is the upsert doing its job.
func IsUniqueViolationOn(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == uniqueViolation && pgErr.ConstraintName == constraint
}

// dataException is the SQLSTATE class whose messages quote the value they
// refuse: `invalid input syntax for type date: "..."`. The other classes
// quote names from the schema and the query.
const dataException = "22"

// quotesAValue are the phrases database/sql and pgx open a failed conversion
// with. Both print the value next, and neither gives the error a type.
var quotesAValue = []string{"converting driver.Value type", "unable to encode", "failed to encode"}

// Loggable is err for a log line: err itself, or a stand-in when its text
// quotes a value from a row or a parameter, which here can be a Client's name
// or date of birth (docs/compliance/log-review.md).
func Loggable(err error) error {
	if err == nil {
		return nil
	}
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && strings.HasPrefix(pgErr.Code, dataException) {
		return fmt.Errorf("data exception in %s, value withheld (SQLSTATE %s)", pgErr.Routine, pgErr.Code)
	}
	if isConversion(err) {
		return errors.New("a value could not be converted, value withheld")
	}
	return err
}

// isConversion reports whether err is a failure to read or write one value,
// the kind whose text quotes it.
func isConversion(err error) bool {
	if errors.As(err, new(*json.SemanticError)) || errors.As(err, new(*strconv.NumError)) || errors.As(err, new(*time.ParseError)) {
		return true
	}
	return slices.ContainsFunc(quotesAValue, func(phrase string) bool { return strings.Contains(err.Error(), phrase) })
}
