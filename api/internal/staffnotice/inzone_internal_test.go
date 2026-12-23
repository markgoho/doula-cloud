package staffnotice

import (
	"testing"
	"time"
)

func TestInZone(t *testing.T) {
	at := time.Date(2027, 3, 14, 4, 30, 0, 0, time.UTC)

	got, err := inZone(at, "America/New_York")
	if err != nil || got.Format(time.RFC3339) != "2027-03-13T23:30:00-05:00" {
		t.Fatalf("inZone = %s, %v", got.Format(time.RFC3339), err)
	}
	if _, err := inZone(at, "Nowhere/Atlantis"); err == nil {
		t.Fatal("a zone that will not load was read as UTC")
	}
}
