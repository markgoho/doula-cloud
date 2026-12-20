package engagementkind_test

import (
	"testing"

	"doula-cloud/api/internal/engagementkind"
)

func TestKind_Title(t *testing.T) {
	t.Parallel()
	for kind, want := range map[engagementkind.Kind]string{
		engagementkind.Birth:      "Birth",
		engagementkind.Postpartum: "Postpartum",
	} {
		if got := kind.Title(); got != want {
			t.Errorf("%q.Title() = %q, want %q", kind, got, want)
		}
	}
}
