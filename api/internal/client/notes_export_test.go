package client_test

import (
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

func TestExportNotes_ANoteThatWillNotOpenIsAnErrorNotABlank(t *testing.T) {
	e := newDataEnv(t)
	seedDataTables(t, e.DB, e.Practice.ID, e.Staff.ID)
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE client_notes SET body = '{"v":1,"enc":"AAAA"}'`); err != nil {
		t.Fatal(err)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_notes`); n != 1 {
		t.Fatalf("notes = %d, want the seeded one", n)
	}

	tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	notes, err := client.ExportNotes(t.Context(), tx, e.Practice.ID)

	if err == nil || notes != nil {
		t.Fatalf("notes = %v, err = %v, want no notes and an error", notes, err)
	}
}
