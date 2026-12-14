package main

import (
	"os/exec"
	"strings"
	"testing"
)

// simclockPackage is the one package in api/ that moves simulated time.
// Everything test-only about it lives behind it.
const simclockPackage = "doula-cloud/api/internal/simclock"

// TestBFFDoesNotDependOnSimclock holds that no test-only time control is
// reachable from a deployed configuration: simclock is imported only by
// cmd/simclock, a binary nothing deploys.
//
// The claim is checked here rather than asserted in a comment, because an
// import added in a year's time would quietly make the comment false.
func TestBFFDoesNotDependOnSimclock(t *testing.T) {
	out, err := exec.CommandContext(t.Context(), "go", "list", "-deps", ".").Output()
	if err != nil {
		// coverage:ignore reason: requires a broken toolchain, not exercised by unit tests
		t.Fatalf("go list -deps: %v", err)
	}
	for pkg := range strings.SplitSeq(strings.TrimSpace(string(out)), "\n") {
		if pkg == simclockPackage {
			t.Fatalf("the BFF binary depends on %s -- simulated-time control is now reachable from a deployed configuration", simclockPackage)
		}
	}
}
