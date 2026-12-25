package main

import (
	"database/sql"
	"testing"
	"time"

	// Registers the "pgx" driver with database/sql; never referenced by name.
	_ "github.com/jackc/pgx/v5/stdlib"
)

const testRole = "app"

// The argument fixtures the usage tests share: a surplus argument and
// a week.
const (
	extraArg  = "extra"
	testDelta = "168h"
)

func TestRun_BadUsage(t *testing.T) {
	cases := [][]string{
		nil,
		{modeInstall},
		{"bogus", testRole},
		{modeInstall, testRole, extraArg},
		{modeRepeatIDs, extraArg},
	}
	for _, args := range cases {
		if err := run(args); err == nil {
			t.Fatalf("run(%v): expected a usage error, got nil", args)
		}
	}
}

func TestRun_RejectsAnUnsafeRoleName(t *testing.T) {
	if err := run([]string{modeInstall, "app; DROP TABLE staff"}); err == nil {
		t.Fatal("expected an error for a role name that isn't a plain identifier")
	}
}

func TestRun_MissingDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")

	for _, args := range [][]string{{modeInstall, testRole}, {modeRepeatIDs}} {
		if err := run(args); err == nil {
			t.Fatalf("run(%v): expected an error when DATABASE_URL is unset, got nil", args)
		}
	}
}

// TestWaitForConnection_TimesOutWhenUnreachable proves the retry loop
// gives up and returns an error once its budget elapses, instead of
// retrying forever, for a DSN nothing is listening on.
func TestWaitForConnection_TimesOutWhenUnreachable(t *testing.T) {
	db, err := sql.Open("pgx", "postgres://app:app@127.0.0.1:1/app?sslmode=disable&connect_timeout=1")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer func() { _ = db.Close() }()

	if err := waitForConnection(t.Context(), db, 300*time.Millisecond); err == nil {
		t.Fatal("expected an error once the timeout elapses, got nil")
	}
}

// TestRun_BadAdvanceUsage covers the argument validation on advance: the
// wrong number of arguments and a duration Go cannot parse are refused
// before any connection is opened.
func TestRun_BadAdvanceUsage(t *testing.T) {
	cases := [][]string{
		{modeAdvance},
		{modeAdvance, testDelta, extraArg},
		{modeAdvance, "a fortnight"},
	}
	for _, args := range cases {
		if err := run(args); err == nil {
			t.Fatalf("run(%v): expected a usage error, got nil", args)
		}
	}
}

// TestRun_AdvanceMissingDatabaseURL proves advance refuses when there is
// no database to move.
func TestRun_AdvanceMissingDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")

	if err := run([]string{modeAdvance, testDelta}); err == nil {
		t.Fatal("expected an error when DATABASE_URL is unset, got nil")
	}
}
