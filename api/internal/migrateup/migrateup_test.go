package migrateup_test

import (
	"database/sql"
	"os"
	"slices"
	"testing"
	"testing/fstest"

	"doula-cloud/api/db/migrations"
	"doula-cloud/api/internal/migrateup"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func creates(table string) *fstest.MapFile {
	return &fstest.MapFile{Data: []byte("-- +goose Up\nCREATE TABLE " + table + " (id int);\n")}
}

func appliedInOrder(t *testing.T, db *sql.DB) []int64 {
	t.Helper()
	rows, err := db.QueryContext(t.Context(), "SELECT version_id FROM goose_db_version WHERE version_id > 0 ORDER BY id")
	if err != nil {
		t.Fatalf("read applied versions: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var versions []int64
	for rows.Next() {
		var v int64
		if err := rows.Scan(&v); err != nil {
			t.Fatalf("scan version: %v", err)
		}
		versions = append(versions, v)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read applied versions: %v", err)
	}
	return versions
}

func TestUp_AppliesAnEarlierVersionThatArrivesAfterALaterOne(t *testing.T) {
	db := testdb.New(t).Admin
	if _, err := db.ExecContext(t.Context(), "DROP TABLE goose_db_version"); err != nil {
		t.Fatalf("forget the applied versions: %v", err)
	}

	files := fstest.MapFS{
		"00001_first.sql":          creates("arrived_first"),
		"20270102030405_later.sql": creates("arrived_later"),
	}
	if err := migrateup.Up(t.Context(), db, files); err != nil {
		t.Fatalf("apply the later version: %v", err)
	}

	files["20270101000000_earlier.sql"] = creates("arrived_earlier")
	files["00002_second.sql"] = creates("arrived_second")
	files["20270103000000_newest.sql"] = creates("arrived_newest")
	if err := migrateup.Up(t.Context(), db, files); err != nil {
		t.Fatalf("apply the earlier versions: %v", err)
	}

	want := []int64{1, 20270102030405, 2, 20270101000000, 20270103000000}
	if got := appliedInOrder(t, db); !slices.Equal(got, want) {
		t.Errorf("applied %v, want %v", got, want)
	}
	if _, err := db.ExecContext(t.Context(), "SELECT FROM arrived_second, arrived_earlier, arrived_newest"); err != nil {
		t.Errorf("a recorded migration did not run: %v", err)
	}
}

func TestUp_LeavesAnInOrderHistoryAlone(t *testing.T) {
	db := testdb.New(t).Admin
	before := appliedInOrder(t, db)
	if !slices.IsSorted(before) {
		t.Fatalf("an empty database applied the migrations out of version order: %v", before)
	}

	if err := migrateup.Up(t.Context(), db, migrations.FS); err != nil {
		t.Fatalf("apply again: %v", err)
	}

	if after := appliedInOrder(t, db); !slices.Equal(after, before) {
		t.Errorf("applied versions changed from %v to %v", before, after)
	}
}

func TestUp_ReportsAMigrationThatFails(t *testing.T) {
	db := testdb.New(t).Admin
	files := fstest.MapFS{"20270102030405_broken.sql": {Data: []byte("-- +goose Up\nSELECT FROM no_such_table;\n")}}

	if err := migrateup.Up(t.Context(), db, files); err == nil {
		t.Fatal("expected an error from a migration that fails, got nil")
	}
}
