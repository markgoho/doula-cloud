package dbpool_test

import (
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/dbpool"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func TestOpenReadsATimestamptzInUTCWhateverTheProcessZone(t *testing.T) {
	db := testdb.New(t)
	prior := time.Local
	time.Local = time.FixedZone("EST", -5*60*60)
	t.Cleanup(func() { time.Local = prior })

	pool, err := dbpool.Open(db.AppURL)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = pool.Close() })

	var got time.Time
	if err := pool.QueryRowContext(t.Context(), `SELECT '2026-11-02T09:00:00Z'::timestamptz`).Scan(&got); err != nil {
		t.Fatalf("scan: %v", err)
	}
	if got.Location() != time.UTC {
		t.Fatalf("location = %v, want UTC", got.Location())
	}
	if want := time.Date(2026, 11, 2, 9, 0, 0, 0, time.UTC); !got.Equal(want) {
		t.Fatalf("instant = %v, want %v", got, want)
	}
}

func TestOpenRefusesAMalformedURL(t *testing.T) {
	if _, err := dbpool.Open("postgres://%zz"); err == nil {
		t.Fatal("Open accepted a malformed URL")
	}
}
