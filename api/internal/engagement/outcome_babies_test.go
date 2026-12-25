package engagement_test

import (
	"encoding/json/v2"
	"maps"
	"net/http"
	"testing"

	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/reqtest"
)

// The two counts as the request names them.
const (
	babiesField    = "babies"
	bornAliveField = "babiesBornAlive"
)

// babiesBody is outcomeBody with the counts a caller sent, each left out
// where it is zero.
func babiesBody(outcome string, babies, alive int, correction bool) map[string]any {
	endedOn := lossOn
	if outcome == "" || outcome == engagement.OutcomeUnknown {
		endedOn = ""
	}
	body := outcomeBody(outcome, endedOn, correction)
	if babies != 0 {
		body[babiesField] = babies
	}
	if alive != 0 {
		body[bornAliveField] = alive
	}
	return body
}

type babies struct {
	Babies    int `json:"babies"`
	BornAlive int `json:"babiesBornAlive"`
}

func (e *env) putBabies(body map[string]any, want int) babies {
	e.T.Helper()
	return reqtest.Expect[babies](e.T, http.MethodPut, e.urlOf(e.Engagement.ID, "/birth-outcome"), want, e.SignedIn, reqtest.JSON(body))
}

func (d babies) is(babiesWant, aliveWant int) bool {
	return d.Babies == babiesWant && d.BornAlive == aliveWant
}

// TestRecordBirthOutcomeHandler_Babies is #4255: each fact has one stored
// form, so one baby and a count alive that is every baby both read back
// absent, and the Staff read agrees with the write.
func TestRecordBirthOutcomeHandler_Babies(t *testing.T) {
	cases := []struct {
		name                  string
		outcome               string
		babies, alive         int
		wantBabies, wantAlive int
	}{
		{"one baby said out loud", engagement.OutcomeLiveBirth, 1, 1, 0, 0},
		{"twins, both born alive", engagement.OutcomeLiveBirth, 2, 2, 2, 0},
		{"twins, one born alive", engagement.OutcomeLiveBirth, 2, 1, 2, 1},
		{"twins, neither born alive", engagement.OutcomeLoss, 2, 0, 2, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newOwnerEnv(t)
			body := babiesBody(tc.outcome, tc.babies, tc.alive, false)

			if got := e.putBabies(body, http.StatusOK); !got.is(tc.wantBabies, tc.wantAlive) {
				t.Fatalf("answered %+v, want %d and %d", got, tc.wantBabies, tc.wantAlive)
			}
			d := e.detail()
			if deref(d.Babies) != tc.wantBabies || deref(d.BabiesBornAlive) != tc.wantAlive {
				t.Fatalf("detail holds %v and %v, want %d and %d", d.Babies, d.BabiesBornAlive, tc.wantBabies, tc.wantAlive)
			}
			if want := tc.outcome == engagement.OutcomeLiveBirth && tc.wantAlive == 0; d.OffersBirthPlan != want {
				t.Fatalf("offersBirthPlan = %v, want %v", d.OffersBirthPlan, want)
			}
			e.putBabies(body, http.StatusOK)
			if n := countFactEntries(t, e.DB, e.Engagement.ID); n != 1 {
				t.Fatalf("fact entries = %d, want the repeat to write none", n)
			}
		})
	}
}

func deref(n *int) int {
	if n == nil {
		return 0
	}
	return *n
}

func TestRecordBirthOutcomeHandler_RefusesCountsThatDoNotFit(t *testing.T) {
	cases := []struct {
		name          string
		outcome       string
		babies, alive int
		field, want   string
	}{
		{"too many babies", engagement.OutcomeLoss, 10, 0, babiesField, engagement.MsgBabiesOutOfRange},
		{"fewer than one", engagement.OutcomeLoss, -1, 0, babiesField, engagement.MsgBabiesOutOfRange},
		{"a count nobody learned", engagement.OutcomeUnknown, 2, 0, babiesField, engagement.MsgBabiesUnwanted},
		{"twins, how many alive not said", engagement.OutcomeLiveBirth, 2, 0, bornAliveField, engagement.MsgBornAliveNeeded},
		{"more alive than there were", engagement.OutcomeLiveBirth, 2, 3, bornAliveField, engagement.MsgBornAliveOutOfRange},
		{"alive on a loss", engagement.OutcomeLoss, 2, 1, bornAliveField, engagement.MsgBornAliveUnwanted},
	}
	e := newOwnerEnv(t)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := reqtest.Expect[struct {
				Details map[string]string `json:"details"`
			}](t, http.MethodPut, e.urlOf(e.Engagement.ID, "/birth-outcome"), http.StatusBadRequest, e.SignedIn,
				reqtest.JSON(babiesBody(tc.outcome, tc.babies, tc.alive, false)))
			if want := map[string]string{tc.field: tc.want}; !maps.Equal(got.Details, want) {
				t.Fatalf("details = %v, want %v", got.Details, want)
			}
		})
	}
	if outcome, _ := e.outcome(); outcome != nil {
		t.Fatalf("birth_outcome = %q, want nothing recorded", *outcome)
	}
}

// TestRecordBirthOutcomeHandler_CountsFreezeAndCorrect: a count is part of
// the frozen outcome, an Owner's correction moves it with both sides in the
// entry, and a clear takes the counts with it.
func TestRecordBirthOutcomeHandler_CountsFreezeAndCorrect(t *testing.T) {
	e := newOwnerEnv(t)
	e.putBabies(babiesBody(engagement.OutcomeLiveBirth, 2, 2, false), http.StatusOK)
	e.putBabies(babiesBody(engagement.OutcomeLiveBirth, 2, 1, false), http.StatusConflict)
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE engagements SET babies_born_alive = 1 WHERE id = $1`, e.Engagement.ID); err == nil {
		t.Fatal("the database let a frozen count move")
	}

	e.putBabies(babiesBody(engagement.OutcomeLiveBirth, 2, 1, true), http.StatusOK)
	var raw []byte
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT diff FROM activity WHERE subject_id = $1 AND action = 'birth_outcome_recorded' ORDER BY created_at DESC, id DESC LIMIT 1`,
		e.Engagement.ID).Scan(&raw); err != nil {
		t.Fatalf("read entry: %v", err)
	}
	var diff struct {
		Before      *int `json:"babiesBefore"`
		After       *int `json:"babiesAfter"`
		AliveBefore *int `json:"babiesBornAliveBefore"`
		AliveAfter  *int `json:"babiesBornAliveAfter"`
	}
	if err := json.Unmarshal(raw, &diff); err != nil {
		t.Fatalf("decode entry: %v", err)
	}
	if deref(diff.Before) != 2 || deref(diff.After) != 2 || diff.AliveBefore != nil || deref(diff.AliveAfter) != 1 {
		t.Fatalf("entry = %s, want both sides of the count", raw)
	}

	if got := e.putBabies(babiesBody("", 0, 0, true), http.StatusOK); !got.is(0, 0) {
		t.Fatalf("cleared, answered %+v", got)
	}
	if d := e.detail(); d.Babies != nil || d.BabiesBornAlive != nil {
		t.Fatalf("cleared, detail holds %v and %v", d.Babies, d.BabiesBornAlive)
	}
}
