package idempotency

import (
	"testing"
	"time"
)

// SetInFlightWait changes how long a duplicate waits, for one test.
func SetInFlightWait(t *testing.T, d time.Duration) {
	t.Helper()
	before := inFlightWait
	inFlightWait = d
	t.Cleanup(func() { inFlightWait = before })
}
