package doulacolor_test

import (
	"testing"

	"doula-cloud/api/internal/doulacolor"
)

func TestColor_IsKnown(t *testing.T) {
	for _, color := range doulacolor.All() {
		if !color.IsKnown() {
			t.Errorf("%q.IsKnown() = false, want true", color)
		}
	}
	for _, color := range []doulacolor.Color{"", "red", "Teal"} {
		if color.IsKnown() {
			t.Errorf("%q.IsKnown() = true, want false", color)
		}
	}
}
