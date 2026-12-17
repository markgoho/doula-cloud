package portalpicture_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/portalpicture"
)

func TestReadableBy_NamesTheStaffEngagementAndInstantItIsGiven(t *testing.T) {
	got := portalpicture.ReadableBy("s.id", "$2", "$3")

	for _, want := range []string{"pv.staff_id = s.id", "pv.engagement_id = $2", "pv.scheduled_at > $3", "pv.scheduled_at IS NOT NULL", "client_portal_holder_left_engagement"} {
		if !strings.Contains(got, want) {
			t.Fatalf("condition = %q, want it to hold %q", got, want)
		}
	}
}
