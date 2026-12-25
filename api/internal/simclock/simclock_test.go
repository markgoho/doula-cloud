package simclock_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/testcontainers/testcontainers-go/modules/postgres"

	"doula-cloud/api/db/migrations"
	"doula-cloud/api/internal/migrateup"
	"doula-cloud/api/internal/simclock"
	"doula-cloud/api/internal/testdb"

	// Registers the "pgx" driver with database/sql; never referenced by name.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// superuserRole is the container's own bootstrap user -- a real
// superuser, standing in for app in the e2e stack (compose.e2e.yaml's
// POSTGRES_USER).
const superuserRole = "simclock"

var (
	maintenanceDSN string
	dbSeq          atomic.Int64
)

// TestMain starts one shared, disposable Postgres container for the
// whole package -- freshDB below creates a genuinely empty database per
// test rather than cloning a migrated template (testdb's own approach),
// because this package's whole job is what happens *before* a database
// has ever seen a migration.
func TestMain(m *testing.M) {
	ctx := context.Background()
	c, err := postgres.Run(ctx, "docker.io/library/postgres:16-alpine",
		postgres.WithDatabase(superuserRole),
		postgres.WithUsername(superuserRole),
		postgres.WithPassword(superuserRole),
		postgres.BasicWaitStrategies(),
		// The labels testdb-reap.ts reads to reap this container if the
		// process is killed before Terminate below (#2096).
		testdb.OwnerLabels(),
		testdb.InMemory(),
	)
	if err != nil {
		fmt.Fprintf(os.Stderr, "simclock: start postgres container: %v\n", err)
		os.Exit(1)
	}
	dsn, err := c.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		fmt.Fprintf(os.Stderr, "simclock: connection string: %v\n", err)
		os.Exit(1)
	}
	u, err := url.Parse(dsn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "simclock: parse dsn: %v\n", err)
		os.Exit(1)
	}
	u.Path = "/" + superuserRole
	maintenanceDSN = u.String()

	code := m.Run()
	if err := c.Terminate(context.Background()); err != nil {
		fmt.Fprintf(os.Stderr, "simclock: terminate postgres container: %v\n", err)
	}
	os.Exit(code)
}

// freshDB creates a brand-new, empty database on the shared container --
// no migrations, no shim -- and returns an admin (superuser) connection
// to it plus its own DSN, for callers that need a second connection
// (e.g. one taken out after an ALTER ROLE, since a pooled connection
// opened beforehand won't see it).
func freshDB(t *testing.T) (*sql.DB, string) {
	t.Helper()
	ctx := context.Background()
	name := fmt.Sprintf("sim_%d", dbSeq.Add(1))

	admin, err := sql.Open("pgx", maintenanceDSN)
	if err != nil {
		t.Fatalf("simclock: open maintenance db: %v", err)
	}
	defer func() { _ = admin.Close() }()
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("simclock: create database: %v", err)
	}
	t.Cleanup(func() {
		a, err := sql.Open("pgx", maintenanceDSN)
		if err != nil {
			return
		}
		defer func() { _ = a.Close() }()
		_, _ = a.ExecContext(context.Background(), "DROP DATABASE "+name+" WITH (FORCE)")
	})

	u, err := url.Parse(maintenanceDSN)
	if err != nil {
		t.Fatalf("simclock: parse maintenance dsn: %v", err)
	}
	u.Path = "/" + name
	dsn := u.String()

	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("simclock: open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db, dsn
}

// openDSN opens a connection to dsn that closes with the test.
func openDSN(t *testing.T, dsn string) *sql.DB {
	t.Helper()
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("simclock: open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// openAs opens a connection to the database dsn names, logged in as role
// (whose password is its name).
func openAs(t *testing.T, dsn, role string) *sql.DB {
	t.Helper()
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("simclock: parse dsn: %v", err)
	}
	u.User = url.UserPassword(role, role)
	return openDSN(t, u.String())
}

// migrate applies the product's own migrations to the database dsn names.
func migrate(t *testing.T, dsn string) {
	t.Helper()
	migrating := openDSN(t, dsn)
	if err := migrateup.Up(t.Context(), migrating, migrations.FS); err != nil {
		t.Fatalf("migrate: %v", err)
	}
}

func TestInstall_PristineDatabaseAdvancesWithTheOffset(t *testing.T) {
	ctx := context.Background()
	db, dsn := freshDB(t)

	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("Install: %v", err)
	}

	// A fresh connection, so the ALTER ROLE ... SET search_path Install
	// just ran is actually in effect for it -- database/sql may still be
	// holding db's own connection open from before that statement ran.
	fresh := openDSN(t, dsn)

	if _, err := fresh.ExecContext(ctx, "CREATE TABLE t (at timestamptz DEFAULT now())"); err != nil {
		t.Fatalf("create table with DEFAULT now(): %v", err)
	}

	if _, err := fresh.ExecContext(ctx, "INSERT INTO t DEFAULT VALUES"); err != nil {
		t.Fatalf("insert before advancing: %v", err)
	}
	var beforeAdvance time.Time
	if err := fresh.QueryRowContext(ctx, "SELECT at FROM t").Scan(&beforeAdvance); err != nil {
		t.Fatalf("select before advancing: %v", err)
	}
	// A small negative delta is ordinary clock skew between this process
	// and the container's own clock, not evidence the row is on
	// simulated time -- only a multi-day gap (what a missed shim would
	// produce) should fail this.
	if delta := time.Since(beforeAdvance); delta < -time.Minute || delta > time.Minute {
		t.Fatalf("row written before any advance should read close to real time, got %v ago", delta)
	}

	if _, err := fresh.ExecContext(ctx, "UPDATE sim.offset_row SET delta = '90 days'"); err != nil {
		t.Fatalf("advance offset: %v", err)
	}
	if _, err := fresh.ExecContext(ctx, "INSERT INTO t DEFAULT VALUES"); err != nil {
		t.Fatalf("insert after advancing: %v", err)
	}
	var afterAdvance time.Time
	if err := fresh.QueryRowContext(ctx, "SELECT at FROM t ORDER BY at DESC LIMIT 1").Scan(&afterAdvance); err != nil {
		t.Fatalf("select after advancing: %v", err)
	}
	if got := afterAdvance.Sub(beforeAdvance); got < 89*24*time.Hour {
		t.Fatalf("row written after a 90-day advance should be ~90 days later, got %v", got)
	}
}

func TestInstall_IdempotentOnAnAlreadyInstalledDatabase(t *testing.T) {
	ctx := context.Background()
	db, _ := freshDB(t)

	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("first Install: %v", err)
	}
	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("second Install should be a no-op, got: %v", err)
	}
}

func TestInstall_RefusesADatabaseMigratedWithoutTheShim(t *testing.T) {
	ctx := context.Background()
	db, dsn := freshDB(t)

	migrate(t, dsn)

	err := simclock.Install(ctx, db, superuserRole)
	if !errors.Is(err, simclock.ErrAlreadyMigrated) {
		t.Fatalf("Install on an already-migrated database: got %v, want ErrAlreadyMigrated", err)
	}
}

func TestInstall_RejectsAnUnsafeRoleName(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.Install(context.Background(), db, "app; DROP TABLE staff"); err == nil {
		t.Fatal("Install should reject a role name that isn't a plain identifier")
	}
}

func TestInstall_ReportsAnInstallFailure(t *testing.T) {
	ctx := context.Background()
	db, dsn := freshDB(t)

	const lowPrivRole = "sim_low_priv"
	if _, err := db.ExecContext(ctx, "CREATE ROLE "+lowPrivRole+" LOGIN PASSWORD '"+lowPrivRole+"'"); err != nil {
		t.Fatalf("create low-privilege role: %v", err)
	}

	// A login role with no CREATE privilege on this database (Postgres
	// 15+'s default, since it isn't the owner) can't run CREATE SCHEMA --
	// exactly the failure this exercises.
	err := simclock.Install(ctx, openAs(t, dsn, lowPrivRole), lowPrivRole)
	if err == nil || errors.Is(err, simclock.ErrAlreadyMigrated) {
		t.Fatalf("Install without CREATE privilege should fail with a plain error, got %v", err)
	}
}

func TestInstall_ReportsAnAlterRoleFailure(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.Install(context.Background(), db, "does_not_exist"); err == nil {
		t.Fatal("Install should fail when the migrating role doesn't exist yet")
	}
}

// grantedRole makes a login role on db that reads simulated time.
func grantedRole(t *testing.T, db *sql.DB, runtimeRole string) {
	t.Helper()
	ctx := t.Context()
	if _, err := db.ExecContext(ctx, "CREATE ROLE "+runtimeRole+" LOGIN PASSWORD '"+runtimeRole+"'"); err != nil {
		t.Fatalf("create runtime role: %v", err)
	}
	if err := simclock.Grant(ctx, db, runtimeRole); err != nil {
		t.Fatalf("Grant: %v", err)
	}
}

func TestGrant_LetsANonSuperuserRoleReadSimulatedTime(t *testing.T) {
	ctx := context.Background()
	db, dsn := freshDB(t)

	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("Install: %v", err)
	}

	const runtimeRole = "app_e2e_test"
	grantedRole(t, db, runtimeRole)

	if _, err := db.ExecContext(ctx, "UPDATE sim.offset_row SET delta = '30 days'"); err != nil {
		t.Fatalf("advance offset: %v", err)
	}

	var readsSimulatedTime bool
	err := openAs(t, dsn, runtimeRole).QueryRowContext(ctx, "SELECT now() > pg_catalog.now() + interval '29 days'").Scan(&readsSimulatedTime)
	if err != nil {
		t.Fatalf("select now() as %s: %v", runtimeRole, err)
	}
	if !readsSimulatedTime {
		t.Fatalf("%s's now() should resolve to sim.now(), not real time", runtimeRole)
	}
}

func TestGrant_RejectsAnUnsafeRoleName(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.Grant(context.Background(), db, "app_e2e; DROP TABLE staff"); err == nil {
		t.Fatal("Grant should reject a role name that isn't a plain identifier")
	}
}

func TestGrant_ReportsAGrantFailure(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.Grant(context.Background(), db, "does_not_exist"); err == nil {
		t.Fatal("Grant should fail when the target role doesn't exist")
	}
}

// repeatingDB is a database with simulated time and repeatable ids, migrated,
// with a runtime role that reads both.
func repeatingDB(t *testing.T, runtimeRole string) (*sql.DB, string) {
	t.Helper()
	// jscpd:ignore-start -- the install-then-reconnect preamble every simclock test on a fresh database opens with
	ctx := t.Context()
	db, dsn := freshDB(t)
	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("Install: %v", err)
	}
	// jscpd:ignore-end
	if err := simclock.RepeatIDs(ctx, db); err != nil {
		t.Fatalf("RepeatIDs: %v", err)
	}
	migrate(t, dsn)
	grantedRole(t, db, runtimeRole)
	return db, dsn
}

func TestRepeatIDs_TwoFreshDatabasesGiveTheirRowsTheSameIDs(t *testing.T) {
	made := func(runtimeRole string) (ids [3]string) {
		_, dsn := repeatingDB(t, runtimeRole)
		admin := openDSN(t, dsn)
		for i := range 2 {
			if err := admin.QueryRowContext(t.Context(), "INSERT INTO practices (name, timezone) VALUES ('P', 'America/New_York') RETURNING id").Scan(&ids[i]); err != nil {
				t.Fatalf("insert practice: %v", err)
			}
		}
		if err := openAs(t, dsn, runtimeRole).QueryRowContext(t.Context(), "SELECT gen_random_uuid()").Scan(&ids[2]); err != nil {
			t.Fatalf("an id as %s: %v", runtimeRole, err)
		}
		return ids
	}
	first, second := made("repeat_a"), made("repeat_b")
	if first != second {
		t.Fatalf("ids = %v and %v, want the same", first, second)
	}
	if first[0] == first[1] || first[1] == first[2] {
		t.Fatalf("one database repeated an id: %v", first)
	}
}

func TestRepeatIDs_CalledAgainGoesOnCounting(t *testing.T) {
	db, dsn := repeatingDB(t, "repeat_again")
	fresh := openDSN(t, dsn)
	var before, after string
	if err := fresh.QueryRowContext(t.Context(), "SELECT gen_random_uuid()").Scan(&before); err != nil {
		t.Fatal(err)
	}
	if err := simclock.RepeatIDs(t.Context(), db); err != nil {
		t.Fatalf("second RepeatIDs: %v", err)
	}
	if err := fresh.QueryRowContext(t.Context(), "SELECT gen_random_uuid()").Scan(&after); err != nil {
		t.Fatal(err)
	}
	if before == after {
		t.Fatalf("an id came back after a second call: %s", before)
	}
}

func TestRepeatIDs_RefusesADatabaseMigratedWithoutIt(t *testing.T) {
	db, dsn := freshDB(t)
	migrate(t, dsn)
	if err := simclock.RepeatIDs(t.Context(), db); !errors.Is(err, simclock.ErrAlreadyMigrated) {
		t.Fatalf("RepeatIDs on a migrated database = %v, want ErrAlreadyMigrated", err)
	}
}

func TestRepeatIDs_NeedsSimulatedTimeFirst(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.RepeatIDs(t.Context(), db); err == nil {
		t.Fatal("RepeatIDs should fail on a database with no sim schema")
	}
}

func TestAdvance_MovesTheOffsetRowForward(t *testing.T) {
	// jscpd:ignore-start -- the install-then-reconnect preamble every simclock test on a fresh database opens with
	ctx := context.Background()
	db, dsn := freshDB(t)
	if err := simclock.Install(ctx, db, superuserRole); err != nil {
		t.Fatalf("Install: %v", err)
	}
	// jscpd:ignore-end
	fresh := openDSN(t, dsn)

	if err := simclock.Advance(ctx, fresh, 48*time.Hour); err != nil {
		t.Fatalf("Advance: %v", err)
	}
	if err := simclock.Advance(ctx, fresh, 24*time.Hour); err != nil {
		t.Fatalf("second Advance: %v", err)
	}
	var days float64
	if err := fresh.QueryRowContext(ctx, "SELECT extract(epoch FROM delta) / 86400 FROM sim.offset_row").Scan(&days); err != nil {
		t.Fatalf("read offset: %v", err)
	}
	if days != 3 {
		t.Fatalf("offset after advancing 48h then 24h = %v days, want 3", days)
	}
}

func TestAdvance_RefusesADeltaThatDoesNotMoveForward(t *testing.T) {
	db, _ := freshDB(t)
	for _, delta := range []time.Duration{0, -time.Hour} {
		if err := simclock.Advance(context.Background(), db, delta); err == nil {
			t.Fatalf("Advance(%s) should refuse a delta that does not move forward", delta)
		}
	}
}

func TestAdvance_ReportsAFailureToMoveTheOffsetRow(t *testing.T) {
	db, _ := freshDB(t)
	if err := simclock.Advance(context.Background(), db, time.Hour); err == nil {
		t.Fatal("Advance should fail on a database with no offset row")
	}
}
