// Command simclock installs or extends simulated time on a sandbox
// Postgres database (see api/internal/simclock). It never runs against a
// deployed database: nothing in scripts/migrate.sh or the deploy
// workflow invokes it, and simclock.Install refuses outright once
// goose's own migrations are present without the shim.
//
// Usage:
//
//	simclock install <role>                      # before `go run ./cmd/migrate`
//	simclock repeat-ids                          # after install, still before migrate
//	simclock grant <role>                        # after that role's CREATE ROLE
//	simclock advance <duration>                  # move the offset row forward
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"os"
	"regexp"
	"time"

	"doula-cloud/api/internal/simclock"

	// Registers the "pgx" driver with database/sql; never referenced by name.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// connectTimeout mirrors cmd/migrate's, which says what waits for Postgres
// before either binary runs.
const connectTimeout = 30 * time.Second

const (
	modeInstall   = "install"
	modeRepeatIDs = "repeat-ids"
	modeGrant     = "grant"
	modeAdvance   = "advance"
)

const usage = "simclock: usage: simclock install|grant <role> | repeat-ids | advance <duration>"

// roleName is checked here too, not only inside simclock.Install/Grant:
// os.Args is this binary's own boundary with the outside world, and the
// role is echoed back in a log line below.
var roleName = regexp.MustCompile(`^[a-z_][a-z0-9_]*$`)

func main() {
	// coverage:ignore reason: exits the process, not exercised by unit tests
	if err := run(os.Args[1:]); err != nil {
		// coverage:ignore reason: exits the process, not exercised by unit tests
		log.Fatal(err)
	}
}

// run is exercised directly by main_test.go for the argument-validation
// and DATABASE_URL-unset paths; everything past that needs a real
// Postgres instance, which the e2e stack (app/e2e/stack.ts) proves
// instead of a unit test.
func run(args []string) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	switch args[0] {
	case modeInstall, modeGrant:
		return runRoleMode(args)
	case modeRepeatIDs:
		return runRepeatIDs(args)
	case modeAdvance:
		return runAdvance(args)
	default:
		return errors.New(usage)
	}
}

// runRoleMode is install and grant: both take one role name.
func runRoleMode(args []string) error {
	if len(args) != 2 {
		return errors.New(usage)
	}
	mode, role := args[0], args[1]
	if !roleName.MatchString(role) {
		return fmt.Errorf("simclock: invalid role name %q", role)
	}

	db, err := openDB()
	if err != nil {
		return err
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	defer func() { _ = db.Close() }()

	ctx := context.Background()
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	if mode == modeInstall {
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		if err := simclock.Install(ctx, db, role); err != nil {
			// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
			return fmt.Errorf("simclock: install: %w", err)
		}
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		log.Printf("simclock: installed, search_path set for %s", role) //nolint:gosec // role already matched roleName above; gosec's taint analysis doesn't see that guard
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		return nil
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	if err := simclock.Grant(ctx, db, role); err != nil {
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		return fmt.Errorf("simclock: grant: %w", err)
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	log.Printf("simclock: granted to %s", role) //nolint:gosec // role already matched roleName above; gosec's taint analysis doesn't see that guard
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	return nil
}

// runRepeatIDs makes the database's own ids repeatable.
func runRepeatIDs(args []string) error {
	if len(args) != 1 {
		return errors.New(usage)
	}
	db, err := openDB()
	if err != nil {
		return err
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	defer func() { _ = db.Close() }()

	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	if err := simclock.RepeatIDs(context.Background(), db); err != nil {
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		return fmt.Errorf("simclock: repeat-ids: %w", err)
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	log.Print("simclock: the database's ids repeat")
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	return nil
}

// runAdvance moves the offset row forward. The duration is Go's own syntax -- 168h for a simulated week.
func runAdvance(args []string) error {
	if len(args) != 2 {
		return errors.New(usage)
	}
	delta, err := time.ParseDuration(args[1])
	if err != nil {
		return fmt.Errorf("simclock: invalid duration %q: %w", args[1], err)
	}

	db, err := openDB()
	if err != nil {
		return err
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	defer func() { _ = db.Close() }()

	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	if err := simclock.Advance(context.Background(), db, delta); err != nil {
		return fmt.Errorf("simclock: advance: %w", err)
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	log.Printf("simclock: advanced by %s", delta) //nolint:gosec // a time.Duration parsed by time.ParseDuration, not free text
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	return nil
}

// openDB connects to DATABASE_URL and waits for Postgres to accept
// connections.
func openDB() (*sql.DB, error) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return nil, errors.New("simclock: DATABASE_URL must be set")
	}

	// coverage:ignore reason: malformed DSN, not exercised by unit tests
	db, err := sql.Open("pgx", dsn)
	// coverage:ignore reason: malformed DSN, not exercised by unit tests
	if err != nil {
		// coverage:ignore reason: malformed DSN, not exercised by unit tests
		return nil, fmt.Errorf("simclock: open db: %w", err)
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	if err := waitForConnection(context.Background(), db, connectTimeout); err != nil {
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		_ = db.Close()
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		return nil, err
	}
	// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
	return db, nil
}

// waitForConnection is cmd/migrate's own helper, duplicated rather than
// shared: cmd packages are deliberately not importable from one another,
// and the eight lines aren't worth a new internal package.
//
// #773 exemption: cmd/simclock is a run-operator CLI, not a production
// request path -- the same reasoning as cmd/migrate's own copy.
func waitForConnection(ctx context.Context, db *sql.DB, timeout time.Duration) error {
	deadline := time.Now().Add(timeout) //nolint:forbidigo // #773: CLI startup wait, not a request path -- see doc comment above
	var lastErr error
	for {
		lastErr = db.PingContext(ctx)
		// coverage:ignore reason: requires a real DB connection, not exercised by unit tests
		if lastErr == nil {
			return nil
		}
		if time.Now().After(deadline) { //nolint:forbidigo // #773: CLI startup wait, not a request path -- see doc comment above
			return fmt.Errorf("simclock: db not reachable after %s: %w", timeout, lastErr)
		}
		time.Sleep(200 * time.Millisecond)
	}
}
