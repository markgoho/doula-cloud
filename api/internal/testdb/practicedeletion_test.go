package testdb_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/testdb"
)

// TestSeedPracticeDeletion proves the fixture lands each standing it is
// asked for, and that 00172's CHECKs accept what it writes.
func TestSeedPracticeDeletion(t *testing.T) {
	db := testdb.New(t)
	requested := time.Date(2026, 9, 15, 10, 0, 0, 0, time.UTC)
	finalize := requested.AddDate(0, 0, 30)

	pending := testdb.SeedPractice(t, db, "Pending")
	testdb.SeedPracticeDeletion(t, db, pending, requested, finalize, nil)
	deleted := testdb.SeedPractice(t, db, "Deleted")
	testdb.SeedPracticeDeletion(t, db, deleted, requested, finalize, &finalize)
	windowed := testdb.SeedPractice(t, db, "In Its Window")
	testdb.SeedPendingDeletion(t, db, windowed)

	for id, want := range map[string]string{pending: "pending_deletion", deleted: "deleted", windowed: "pending_deletion"} {
		if got := testdb.Scalar[string](t, db.Admin, `SELECT standing::text FROM practices WHERE id = $1`, id); got != want {
			t.Errorf("standing = %s, want %s", got, want)
		}
	}
}

func TestSeedExport(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Exported Practice")

	id := testdb.SeedExport(t, db, practiceID)

	got := testdb.Scalar[string](t, db.Admin,
		`SELECT subject_id::text FROM activity WHERE id = $1 AND action = 'practice_data_exported'`, id)
	if got != practiceID {
		t.Fatalf("the seeded export is about %q, want the Practice %q", got, practiceID)
	}
}
