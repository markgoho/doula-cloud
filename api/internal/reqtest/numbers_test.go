package reqtest_test

import (
	"testing"

	"doula-cloud/api/internal/reqtest"
)

func TestNumbersIn_FindsALeakedNumberAndNoneInAnIDOrATime(t *testing.T) {
	for text, leaks := range map[string]bool{
		`{"minutes":437}`:                      true,
		"437 minutes":                          true,
		`{"hours":7.28}`:                       true,
		`{"amountCents":4500}`:                 true,
		"$45.00 an hour":                       true,
		"98ab2437-d376-42b0-9a55-674ed89b4500": false,
		"2026-12-22T10:17:07.437281Z":          false,
		"2026-12-22T10:17:45.00-05:00":         false,
		`{"revision":"4500"}`:                  false,
	} {
		if got := reqtest.NumbersIn(text, "437", "7.28", "4500", "45.00"); (len(got) > 0) != leaks {
			t.Errorf("%q: found %v, want a leak = %v", text, got, leaks)
		}
	}
}
