package activity_test

import (
	"os"
	"regexp"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
)

var screenTitle = regexp.MustCompile(`(?m)^\t([a-z_]+): (?:'([^']+)'|"([^"]+)"),?$`)

// The export's words are the screen's: every action the app words, word for
// word, and the two titles it takes from what an entry says.
func TestTitles_AreTheScreens(t *testing.T) {
	src, err := os.ReadFile("../../../app/src/lib/activityEntry.ts")
	if err != nil {
		t.Fatal(err)
	}
	_, rest, _ := strings.Cut(string(src), "const TITLES = {")
	table, _, _ := strings.Cut(rest, "} satisfies")
	screen := map[string]string{}
	for _, m := range screenTitle.FindAllStringSubmatch(table, -1) {
		screen[m[1]] = m[2] + m[3]
	}
	for _, action := range activity.Actions() {
		if got := activity.Title(action, "{}"); got != screen[action] {
			t.Errorf("Title(%s) = %q, and activityEntry.ts says %q", action, got, screen[action])
		}
	}
	for _, words := range []string{"title = 'Pregnancy ended'", "title = 'Visit booked'"} {
		if !strings.Contains(string(src), words) {
			t.Errorf("activityEntry.ts has no %s", words)
		}
	}
}

func TestTitle_ReadsWhatTheEntrySays(t *testing.T) {
	const outcome, moved = string(activity.ActionBirthOutcomeRecorded), string(activity.ActionVisitScheduled)
	for _, tc := range []struct{ action, diff, want string }{
		{outcome, `{"birthOutcomeAfter":"loss"}`, "Pregnancy ended"},
		{outcome, `{"birthOutcomeAfter":"live_birth"}`, "Birth recorded"},
		{moved, `{"scheduledAtBefore":null,"scheduledAtAfter":"2027-01-04T15:00:00Z"}`, "Visit booked"},
		{moved, `{"scheduledAtBefore":"2027-01-03T15:00:00Z","scheduledAtAfter":"2027-01-04T15:00:00Z"}`, "Visit moved"},
		{moved, "", "Visit moved"},
		{"an_older_action", "{}", "An older action"},
		{"", "", ""},
	} {
		if got := activity.Title(tc.action, tc.diff); got != tc.want {
			t.Errorf("Title(%q, %s) = %q, want %q", tc.action, tc.diff, got, tc.want)
		}
	}
}
