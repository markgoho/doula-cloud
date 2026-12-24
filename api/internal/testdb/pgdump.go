package testdb

import (
	"io"
	"testing"

	tcexec "github.com/testcontainers/testcontainers-go/exec"
)

// PgDump returns what the container's own pg_dump writes about db, given
// args.
func PgDump(t *testing.T, db *DB, args ...string) string {
	t.Helper()
	var name string
	// coverage:ignore reason: query failure, not exercised by the happy-path test
	if err := db.Admin.QueryRowContext(t.Context(), "SELECT current_database()").Scan(&name); err != nil {
		t.Fatalf("testdb: read database name: %v", err)
	}
	command := append([]string{"pg_dump", "--username=testdb", "--dbname=" + name}, args...)
	code, out, err := container.Exec(t.Context(), command, tcexec.Multiplexed())
	// coverage:ignore reason: container engine failure, not exercised by the happy-path test
	if err != nil {
		t.Fatalf("testdb: run pg_dump: %v", err)
	}
	text, err := io.ReadAll(out)
	// coverage:ignore reason: container engine failure, not exercised by the happy-path test
	if err != nil {
		t.Fatalf("testdb: read pg_dump output: %v", err)
	}
	// coverage:ignore reason: pg_dump failure, not exercised by the happy-path test
	if code != 0 {
		t.Fatalf("testdb: pg_dump exited %d: %s", code, text)
	}
	return string(text)
}
