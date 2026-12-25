// Package stackswitch holds the switches only the end-to-end stack
// (app/e2e/stack.ts) turns on, and the gate that keeps them off
// everywhere else (#1833):
//
//   - ClockVar makes the BFF's clock follow sim.offset_row, the offset a
//     simulation jump moves (#762), so clock.Now(ctx) and the database's
//     now() tell the same time after a jump.
//   - LegalVar appends versions to the shipped legal history
//     (api/internal/legal), so a spec can publish a material version the
//     shipped history does not have, without a fixture in history.json.
//   - AddressScaleVar multiplies the cap of every per-address rate limit
//     (ratelimit.IPRule), since every request the suite makes arrives
//     from the one loopback address (#1858).
//   - ConnectedAccountsVar has the accounts the stack makes up read as
//     connected to Stripe, with no call to Stripe (#4663).
//   - IDsVar makes the ids the BFF gives records the same on every run of
//     the same requests (#4660).
//
// # The gate
//
// Any switch set, the BFF refuses to start unless both of the stack's
// own marks are present: FIREBASE_AUTH_EMULATOR_HOST is set, and the
// database carries the sim schema. Cloud Run sets neither. The first
// would send every sign-in to an emulator that does not exist there, and
// the second is installed by simclock only into a database that has
// never seen a migration (simclock.ErrAlreadyMigrated), which a deployed
// database never is. A switch set without both is a mistake, so it stops
// the process rather than being ignored.
//
// Unset, no switch reads the database or the environment past its own
// name: the clock is clock.Real, the history is the shipped one, and the
// per-address caps are the ones the code states.
package stackswitch

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"strconv"
	"sync/atomic"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/legal"

	// The "pgx" driver the clock's own pool opens with.
	_ "github.com/jackc/pgx/v5/stdlib"
)

const (
	// ClockVar is the switch that, set to "1", makes the clock follow
	// sim.offset_row.
	ClockVar = "E2E_CLOCK_FOLLOWS_SIM_OFFSET"
	// LegalVar is the switch holding a JSON list of versions to append to the shipped
	// history, each {"document", "effective", "material", "change"}.
	LegalVar = "E2E_LEGAL_VERSIONS"
	// AddressScaleVar is the switch holding a whole number above zero
	// that every per-address rate-limit cap is multiplied by.
	AddressScaleVar = "E2E_ADDRESS_RATE_LIMIT_SCALE"
	// ClearinghouseVar is the switch that, set to "1", mounts the seam a
	// spec scripts the clearinghouse Fake through (clearinghouse.Seam).
	ClearinghouseVar = "E2E_CLEARINGHOUSE_SEAM"
	// ConnectedAccountsVar is the switch that, set to "1", has the Stripe
	// accounts the stack makes up read as connected (ConnectedAccounts).
	ConnectedAccountsVar = "E2E_CONNECTED_ACCOUNTS"
	// IDsVar is the switch that, set to "1", makes the BFF's ids
	// repeatable (IDs).
	IDsVar = "E2E_REPEATABLE_IDS"
	// MarkerVar is the stack's mark in the environment: the Firebase
	// Auth emulator's address.
	MarkerVar = "FIREBASE_AUTH_EMULATOR_HOST"
	// DatabaseURLVar is the connection string the stack's clock opens
	// its own pool from.
	DatabaseURLVar = "DATABASE_URL"
)

// ErrNotTheStack is returned when a switch is set in a process that does
// not carry both of the stack's marks.
var ErrNotTheStack = errors.New("stackswitch: an end-to-end switch is set outside the end-to-end stack")

// offsetQuery reads the offset in microseconds, the precision of a
// Postgres interval.
const offsetQuery = `SELECT (extract(epoch FROM delta) * 1000000)::bigint FROM sim.offset_row`

// offsetReadTimeout bounds one read of the offset, so a read that cannot
// reach the database keeps the last offset rather than holding a request.
const offsetReadTimeout = 5 * time.Second

func closeNothing() error { return nil }

// Clock returns the clock the BFF reads, and what releases it:
// clock.Real with ClockVar unset, and on the stack, real time plus
// sim.offset_row's delta, read again on every call so a jump is followed
// at once.
//
// That read goes through a one-connection pool of the clock's own,
// opened from DatabaseURLVar, never through db. clock.Now runs inside a
// request's transaction, so a read that waited on the request pool would
// hold one connection while asking for another, and a capped pool
// deadlocks once every connection is held that way (#2432).
func Clock(ctx context.Context, getenv func(string) string, db *sql.DB) (clock.Clock, func() error, error) {
	on, err := isOn(ctx, getenv, db, ClockVar)
	if err != nil {
		return nil, nil, err
	}
	if !on {
		return clock.Real, closeNothing, nil
	}
	own, err := oneConnection(getenv)
	if err != nil {
		// coverage:ignore reason: oneConnection never fails
		return nil, nil, err
	}
	// The clock outlives the call that built it, so it keeps ctx's values
	// and drops its cancellation.
	base := context.WithoutCancel(ctx)
	var last atomic.Int64
	read := func() (int64, error) {
		readCtx, cancel := context.WithTimeout(base, offsetReadTimeout)
		defer cancel()
		var micros int64
		if err := own.QueryRowContext(readCtx, offsetQuery).Scan(&micros); err != nil {
			return 0, fmt.Errorf("stackswitch: read sim.offset_row: %w", err)
		}
		return micros, nil
	}
	micros, err := read()
	if err != nil {
		_ = own.Close()
		return nil, nil, err
	}
	last.Store(micros)
	return func() time.Time {
		micros, err := read()
		if err != nil {
			// A Clock cannot return an error. The last offset read is
			// the nearest true answer, and the log says why it is old.
			log.Printf("stackswitch: read sim.offset_row: %v; keeping the last offset", err)
			micros = last.Load()
		} else {
			last.Store(micros)
		}
		return clock.Real().Add(time.Duration(micros) * time.Microsecond)
	}, own.Close, nil
}

// appendedVersion is one version LegalVar adds. A price of a Credit and
// a price rise are left out on purpose: publishing a version that states
// a price asks Stripe for a Price at it, and the stack has no Stripe in
// CI.
type appendedVersion struct {
	Document  string `json:"document"`
	Effective string `json:"effective"`
	Material  bool   `json:"material"`
	Change    string `json:"change"`
}

// Legal returns the legal history the BFF reads: shipped with LegalVar
// unset, and on the stack, a copy of shipped with LegalVar's versions
// appended, each later than its document's last. shipped itself is never
// changed.
func Legal(ctx context.Context, getenv func(string) string, db *sql.DB, shipped []legal.Document) ([]legal.Document, error) {
	raw := getenv(LegalVar)
	if raw == "" {
		return shipped, nil
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return nil, err
	}
	versions, err := decodeVersions(raw)
	if err != nil {
		return nil, err
	}
	history := make([]legal.Document, len(shipped))
	for i, doc := range shipped {
		doc.Versions = append([]legal.Version(nil), doc.Versions...)
		history[i] = doc
	}
	for _, v := range versions {
		if err := appendVersion(history, v); err != nil {
			return nil, err
		}
	}
	return history, nil
}

// knownFields is appendedVersion's JSON names. A field outside them, such
// as a price, is refused rather than dropped: a version that silently
// lost a field would publish something other than what the spec wrote.
var knownFields = map[string]bool{"document": true, "effective": true, "material": true, "change": true}

// decodeVersions reads LegalVar's list. json.Unmarshal, not a Decoder
// with DisallowUnknownFields: a Decoder outside apierr is what
// apierr's TestNoDirectJSONUsage refuses, so the field names are
// checked by hand instead.
func decodeVersions(raw string) ([]appendedVersion, error) {
	var fields []map[string]jsontext.Value
	if err := json.Unmarshal([]byte(raw), &fields); err != nil {
		return nil, fmt.Errorf("stackswitch: %s: %w", LegalVar, err)
	}
	for _, f := range fields {
		for name := range f {
			if !knownFields[name] {
				return nil, fmt.Errorf("stackswitch: %s: unknown field %q", LegalVar, name)
			}
		}
	}
	var versions []appendedVersion
	if err := json.Unmarshal([]byte(raw), &versions); err != nil {
		return nil, fmt.Errorf("stackswitch: %s: %w", LegalVar, err)
	}
	return versions, nil
}

// appendVersion appends v to its document in history.
func appendVersion(history []legal.Document, v appendedVersion) error {
	if _, err := time.Parse(time.DateOnly, v.Effective); err != nil {
		return fmt.Errorf("stackswitch: %s: effective %q is not a date", LegalVar, v.Effective)
	}
	if v.Change == "" {
		return fmt.Errorf("stackswitch: %s: the version of %s on %s says no change", LegalVar, v.Document, v.Effective)
	}
	for i := range history {
		doc := &history[i]
		if doc.Path != "/"+v.Document {
			continue
		}
		if n := len(doc.Versions); n > 0 && v.Effective <= doc.Versions[n-1].Effective {
			return fmt.Errorf("stackswitch: %s: %s %s is not later than its last version", LegalVar, v.Document, v.Effective)
		}
		doc.Versions = append(doc.Versions, legal.Version{Effective: v.Effective, Material: v.Material, Change: v.Change})
		return nil
	}
	return fmt.Errorf("stackswitch: %s: no document %q", LegalVar, v.Document)
}

// AddressScale returns what every per-address rate-limit cap is
// multiplied by: 1 with AddressScaleVar unset, and on the stack the
// switch's value. The whole suite reaches the BFF from one address, so a
// single pass spends more of a cap sized for one caller than that caller
// ever would (#1858). Only the address dimension is scaled
// (ratelimit.SetAddressScale): a Bearer token, a session or an email is
// still held to its own cap, and the scaled cap still refuses.
func AddressScale(ctx context.Context, getenv func(string) string, db *sql.DB) (int, error) {
	raw := getenv(AddressScaleVar)
	if raw == "" {
		return 1, nil
	}
	scale, err := strconv.Atoi(raw)
	if err != nil || scale < 1 {
		return 0, fmt.Errorf("stackswitch: %s must be a whole number above zero or unset, not %q", AddressScaleVar, raw)
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return 0, err
	}
	return scale, nil
}

// isOn is whether the switch name, which is "1" or unset, is set, behind the
// gate when it is.
func isOn(ctx context.Context, getenv func(string) string, db *sql.DB, name string) (bool, error) {
	switch getenv(name) {
	case "":
		return false, nil
	case "1":
		return true, requireStack(ctx, getenv, db)
	default:
		return false, fmt.Errorf("stackswitch: %s must be 1 or unset, not %q", name, getenv(name))
	}
}

// oneConnection opens a pool of one connection to the stack's database, for a
// read that can't wait on the request pool. It connects on first use.
func oneConnection(getenv func(string) string) (*sql.DB, error) {
	own, err := sql.Open("pgx", getenv(DatabaseURLVar))
	if err != nil {
		// coverage:ignore reason: pgx's sql.Open never fails; it connects on first use
		return nil, fmt.Errorf("stackswitch: open a pool: %w", err)
	}
	own.SetMaxOpenConns(1)
	return own, nil
}

// requireStack is the gate: both of the stack's marks, or ErrNotTheStack.
func requireStack(ctx context.Context, getenv func(string) string, db *sql.DB) error {
	if getenv(MarkerVar) == "" {
		return fmt.Errorf("%w: %s is unset", ErrNotTheStack, MarkerVar)
	}
	var installed bool
	if err := db.QueryRowContext(ctx, `SELECT to_regclass('sim.offset_row') IS NOT NULL`).Scan(&installed); err != nil {
		// coverage:ignore reason: DB connection failure, not exercised by unit tests -- to_regclass answers NULL rather than failing on a missing table
		return fmt.Errorf("%w: read the sim schema: %w", ErrNotTheStack, err)
	}
	if !installed {
		return fmt.Errorf("%w: the database has no sim schema", ErrNotTheStack)
	}
	return nil
}
