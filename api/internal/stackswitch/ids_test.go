package stackswitch_test

import (
	"errors"
	"slices"
	"sync"
	"testing"

	"github.com/google/uuid"

	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/testdb"
)

func idsEnv(value, databaseURL string) func(string) string {
	return env(map[string]string{stackswitch.MarkerVar: marker, stackswitch.IDsVar: value, stackswitch.DatabaseURLVar: databaseURL})
}

// countingDB is a stack database that counts its ids, as simclock.RepeatIDs
// leaves one. That refuses a database with migrations, which this one has.
func countingDB(t *testing.T) *testdb.DB {
	t.Helper()
	db := stackDB(t, "0")
	if _, err := db.Admin.ExecContext(t.Context(), `
		CREATE SEQUENCE sim.ids;
		CREATE FUNCTION sim.gen_random_uuid() RETURNS uuid
		    LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
		    AS $$ SELECT md5('sim' || nextval('sim.ids'))::uuid $$;`); err != nil {
		t.Fatalf("count ids: %v", err)
	}
	return db
}

// useIDs turns the switch on for db, until the test ends.
func useIDs(t *testing.T, db *testdb.DB) {
	t.Helper()
	release, err := stackswitch.IDs(t.Context(), idsEnv("1", db.AppURL), db.App)
	if err != nil {
		t.Fatalf("IDs: %v", err)
	}
	t.Cleanup(func() { _ = release() })
}

func threeIDs() []string {
	return []string{uuid.NewString(), uuid.NewString(), uuid.NewString()}
}

func TestIDs_UnsetStaysRandomAndReadsNoDatabase(t *testing.T) {
	start := func() []string {
		release, err := stackswitch.IDs(t.Context(), env(map[string]string{stackswitch.MarkerVar: marker}), nil)
		if err != nil {
			t.Fatalf("IDs: %v", err)
		}
		if err := release(); err != nil {
			t.Fatalf("release: %v", err)
		}
		return threeIDs()
	}
	if first, second := start(), start(); slices.Equal(first, second) {
		t.Fatalf("two starts with the switch unset both gave %v", first)
	}
}

func TestIDs_ComeFromTheDatabasesCount(t *testing.T) {
	db := countingDB(t)
	useIDs(t, db)
	from := func(place int) []string {
		if _, err := db.Admin.ExecContext(t.Context(), `SELECT setval('sim.ids', $1)`, place); err != nil {
			t.Fatalf("move the count: %v", err)
		}
		return threeIDs()
	}
	first, other, again := from(1), from(1000), from(1)
	if !slices.Equal(first, again) {
		t.Fatalf("one place in the count gave %v and %v, want the same ids", first, again)
	}
	if slices.Equal(first, other) {
		t.Fatalf("two places in the count both gave %v", first)
	}
	if first[0] == first[1] || first[1] == first[2] {
		t.Fatalf("one start repeated an id: %v", first)
	}
}

func TestIDs_ReleasedAreRandomAgain(t *testing.T) {
	db := countingDB(t)
	release, err := stackswitch.IDs(t.Context(), idsEnv("1", db.AppURL), db.App)
	if err != nil {
		t.Fatalf("IDs: %v", err)
	}
	if err := release(); err != nil {
		t.Fatalf("release: %v", err)
	}
	if id, err := uuid.NewRandom(); err != nil {
		t.Fatalf("after the release = %s, %v, want uuid's own source", id, err)
	}
}

func TestIDs_StayDistinctWhenRequestsRunAtOnce(t *testing.T) {
	useIDs(t, countingDB(t))
	const callers, each = 8, 200
	made := make([][]string, callers)
	var wg sync.WaitGroup
	for i := range callers {
		wg.Go(func() {
			for range each {
				made[i] = append(made[i], uuid.NewString())
			}
		})
	}
	wg.Wait()
	seen := map[string]bool{}
	for _, id := range slices.Concat(made...) {
		seen[id] = true
	}
	if len(seen) != callers*each {
		t.Fatalf("%d distinct ids, want %d", len(seen), callers*each)
	}
}

func TestIDs_FailWhenTheDatabaseCannotCount(t *testing.T) {
	useIDs(t, stackDB(t, "0"))
	if id, err := uuid.NewRandom(); err == nil {
		t.Fatalf("drew %s from a database with no count", id)
	}
}

func TestIDs_RefusesAnythingButTheStack(t *testing.T) {
	stack := stackDB(t, "0")
	for name, tc := range map[string]struct {
		getenv func(string) string
		db     *testdb.DB
		is     error
	}{
		"a value other than 1":   {idsEnv("true", ""), stack, nil},
		"without the marker":     {env(map[string]string{stackswitch.IDsVar: "1"}), stack, stackswitch.ErrNotTheStack},
		"without the sim schema": {idsEnv("1", ""), testdb.New(t), stackswitch.ErrNotTheStack},
		"with no way to its own pool": {
			idsEnv("1", "postgres://nobody@127.0.0.1:1/none?connect_timeout=1"), stack, nil,
		},
	} {
		_, err := stackswitch.IDs(t.Context(), tc.getenv, tc.db.App)
		if err == nil || (tc.is != nil && !errors.Is(err, tc.is)) {
			t.Errorf("%s = %v, want a refusal", name, err)
		}
	}
}
