package testdb_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

func TestPgDump_DumpsTheClonesOwnSchema(t *testing.T) {
	db := testdb.New(t)
	if _, err := db.Admin.ExecContext(t.Context(), "CREATE TABLE only_in_this_clone (id int)"); err != nil {
		t.Fatalf("create table: %v", err)
	}

	if got := testdb.PgDump(t, db, "--schema-only"); !strings.Contains(got, "CREATE TABLE public.only_in_this_clone") {
		t.Errorf("the dump does not hold the clone's table: %.200s", got)
	}
	if got := testdb.PgDump(t, testdb.New(t), "--schema-only"); strings.Contains(got, "only_in_this_clone") {
		t.Error("another clone's dump holds the table")
	}
}
