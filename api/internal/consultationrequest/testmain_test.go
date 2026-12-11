package consultationrequest_test

import (
	"bytes"
	"log"
	"os"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// TestMain terminates the shared Postgres container testdb.New starts for
// this test process -- see testdb.Main's doc comment.
func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// captureLog sends the standard logger's output to a buffer until the
// test ends, and returns a function that reads it.
func captureLog(t *testing.T) func() string {
	t.Helper()
	var out bytes.Buffer
	log.SetOutput(&out)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return out.String
}
