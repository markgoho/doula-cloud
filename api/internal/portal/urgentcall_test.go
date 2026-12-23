package portal_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

const (
	urgentPhone = "+15855550142"
	urgentLine  = "Labor, or bleeding"
	bornOn      = "2027-06-10"
)

func (e *env) setUrgentCall(practiceID string) {
	e.T.Helper()
	e.Exec(`UPDATE practices SET urgent_call_phone = $2, urgent_call_line = $3 WHERE id = $1`, practiceID, urgentPhone, urgentLine)
}

func TestDetailHandler_UrgentCall(t *testing.T) {
	for name, tc := range map[string]struct {
		outcome, endedOn, wantLine string
		completed                  bool
	}{
		"nothing recorded yet": {wantLine: urgentLine},
		"a live birth":         {outcome: outcomeLiveBirth, endedOn: bornOn, wantLine: urgentLine},
		"a loss":               {outcome: outcomeLoss, endedOn: "2027-03-04"},
		"an unknown outcome":   {outcome: "unknown"},
		"care that has ended":  {outcome: outcomeLiveBirth, endedOn: bornOn, completed: true, wantLine: urgentLine},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnvWithOutcome(t, tc.outcome, tc.endedOn)
			e.setUrgentCall(e.Practice.ID)
			if tc.completed {
				e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = 'care_complete' WHERE id = $1`, e.Engagement.ID)
			}

			out := e.detail()

			if out.UrgentCallPhone != urgentPhone || out.UrgentCallLine != tc.wantLine {
				t.Fatalf("urgent call = %q, %q, want %q, %q", out.UrgentCallPhone, out.UrgentCallLine, urgentPhone, tc.wantLine)
			}
		})
	}
}

func TestDetailHandler_UrgentCallIsAbsentWhereHerPracticeSetNone(t *testing.T) {
	e := newEnv(t)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Someone Else's Practice"))
	e.setUrgentCall(other.ID)

	fields := e.detailFields()

	for _, key := range []string{"urgentCallPhone", "urgentCallLine"} {
		if raw, present := fields[key]; present {
			t.Fatalf("%s = %s, want it absent", key, raw)
		}
	}
}
