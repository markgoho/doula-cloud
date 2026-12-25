package plans_test

import (
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const wishFields = `[
	{"id":"music","type":"short_text","label":"Music","order":0},
	{"id":"lights","type":"short_text","label":"Lighting","order":1},
	{"id":"notify","type":"multi_select","label":"Notify","options":["Partner","Doula"],"order":2}
]`

const (
	quiet       = "Quiet"
	loud        = "Loud"
	dim         = "Low"
	partner     = "Partner"
	lightsField = "lights"
	notifyField = "notify"
	placeField  = "place"
)

func music(was, answer plans.Answer) plans.AnswerChange {
	return plans.AnswerChange{FieldID: "music", Was: was, Answer: answer}
}

func (e *env) refusedChanges(changes ...plans.AnswerChange) plans.AnswerConflictResponse {
	e.T.Helper()
	return reqtest.Expect[plans.AnswerConflictResponse](e.T, http.MethodPatch, e.instanceURL(birthPlanType, ""), http.StatusConflict, e.SignedIn,
		reqtest.JSON(plans.PatchInstanceRequest{Changes: changes}))
}

func (e *env) editDiffs() []string {
	e.T.Helper()
	return testdb.Column[string](e.T, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = 'birth_plan_edited' ORDER BY created_at, id`, e.Engagement.ID)
}

func TestPatchInstanceHandler_KeepsAColleaguesOtherAnswer(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, wishFields, `{"music":"Quiet"}`)

	e.patchAnswers(birthPlanType, music(quiet, loud))
	out := e.patchAnswers(birthPlanType, plans.AnswerChange{FieldID: lightsField, Answer: dim})

	if out.Answers["music"] != loud || out.Answers[lightsField] != dim {
		t.Fatalf("answers = %+v, want both changes", out.Answers)
	}
}

func TestPatchInstanceHandler_RefusesTheWholeSaveOverAColleaguesAnswer(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, wishFields, `{"music":"Loud"}`)
	e.setAcknowledged()

	refused := e.refusedChanges(music(quiet, "Harp"), plans.AnswerChange{FieldID: lightsField, Answer: dim})

	if refused.Message != plans.MsgAnswersChanged || !slices.Equal(refused.Conflicts, []string{"music"}) || refused.Answers["music"] != loud {
		t.Fatalf("refusal = %+v, want music named with the saved answer", refused)
	}
	if _, stored := refused.Answers[lightsField]; stored {
		t.Fatalf("the refusal's answers = %+v, want only what is saved", refused.Answers)
	}
	got := e.instance(birthPlanType)
	if got.Answers["music"] != loud || len(got.Answers) != 1 || got.ClientAcknowledgedAt == nil || len(e.editDiffs()) != 0 {
		t.Fatalf("after the refusal: %+v with %d edits, want nothing written", got, len(e.editDiffs()))
	}

	out := e.patchAnswers(birthPlanType, music(loud, "Harp"))
	if out.Answers["music"] != "Harp" {
		t.Fatalf("answers = %+v, want the save made on the current answer to land", out.Answers)
	}
}

// A colleague's cleared answer was the last one, and the Plan holds none now
// (#3712).
func TestPatchInstanceHandler_ARefusalSaysThePlanHoldsNoAnswers(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, wishFields, `{}`)

	if refused := e.refusedChanges(music(quiet, "Harp")); refused.Answers == nil || len(refused.Answers) != 0 {
		t.Fatalf("answers = %#v, want them there and empty", refused.Answers)
	}
}

func TestPatchInstanceHandler_ARepeatIsNoConflict(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, wishFields, `{"music":"Quiet"}`)
	changes := []plans.AnswerChange{
		music(quiet, ""),
		{FieldID: notifyField, Answer: []any{partner, "Doula"}},
	}

	e.patchAnswers(birthPlanType, changes...)
	out := e.patchAnswers(birthPlanType, changes...)
	e.patchAnswers(birthPlanType, plans.AnswerChange{FieldID: notifyField, Was: []any{}, Answer: []any{"Doula", partner}})

	if _, kept := out.Answers["music"]; kept {
		t.Fatalf("answers = %+v, want music cleared", out.Answers)
	}
	if diffs := e.editDiffs(); len(diffs) != 1 {
		t.Fatalf("edits = %q, want one", diffs)
	}
}

func TestPatchInstanceHandler_RecordsOnlyWhatItWrote(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, wishFields, `{"music":"Quiet"}`)

	e.patchAnswers(birthPlanType, music(quiet, quiet), plans.AnswerChange{FieldID: lightsField, Answer: dim})

	diffs := e.editDiffs()
	want := `{"answers": [{"fieldId": "lights", "question": "Lighting"}], "planType": "birth_plan"}`
	if len(diffs) != 1 || diffs[0] != want {
		t.Fatalf("diffs = %q, want only %q", diffs, want)
	}
}

// The ledger row names the question and keeps the answer's text out, and the
// Care Plan's row is its own action.
func TestPatchInstanceHandler_RecordsWhichCarePlanQuestionChanged(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(carePlanType, wishFields, `{}`)

	e.patchAnswers(carePlanType, music(nil, loud))

	diffs := testdb.Column[string](t, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = 'care_plan_edited'`, e.Engagement.ID)
	want := `{"answers": [{"fieldId": "music", "question": "Music"}], "planType": "care_plan"}`
	if len(diffs) != 1 || diffs[0] != want {
		t.Fatalf("diffs = %q, want only %q", diffs, want)
	}
}

func TestPatchInstanceHandler_TwoSavesAtOnce(t *testing.T) {
	for _, tc := range []struct {
		name   string
		second plans.AnswerChange
		want   []int
		edits  int
	}{
		{"different answers", plans.AnswerChange{FieldID: lightsField, Answer: dim}, []int{http.StatusOK, http.StatusOK}, 2},
		{"the same answer", music(quiet, "Harp"), []int{http.StatusOK, http.StatusConflict}, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			e.seedInstance(birthPlanType, wishFields, `{"music":"Quiet"}`)
			e.DB.OptOutOfOneConnectionPool("the saves must overlap, each on its own connection, for the row lock to be what orders them")

			held, err := e.DB.Admin.BeginTx(t.Context(), nil)
			if err != nil {
				t.Fatalf("begin the holding transaction: %v", err)
			}
			defer func() { _ = held.Rollback() }()
			if _, err := held.ExecContext(t.Context(), `SELECT 1 FROM plan_instances WHERE engagement_id = $1 FOR UPDATE`, e.Engagement.ID); err != nil {
				t.Fatalf("hold the Plan: %v", err)
			}

			statuses := make([]int, 2)
			var wg sync.WaitGroup
			for i, change := range []plans.AnswerChange{music(quiet, loud), tc.second} {
				wg.Go(func() {
					resp := reqtest.Do(t, http.MethodPatch, e.instanceURL(birthPlanType, ""), e.SignedIn,
						reqtest.JSON(plans.PatchInstanceRequest{Changes: []plans.AnswerChange{change}}))
					statuses[i] = resp.StatusCode
					_ = resp.Body.Close()
				})
			}
			waiting := 0
			for deadline := time.Now().Add(20 * time.Second); waiting < 2 && time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
				if err := e.DB.Admin.QueryRowContext(t.Context(),
					`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting); err != nil {
					t.Errorf("count the waiting saves: %v", err)
					break
				}
			}
			_ = held.Rollback()
			wg.Wait()

			if waiting != 2 {
				t.Fatalf("saves waiting at once = %d, want 2", waiting)
			}
			slices.Sort(statuses)
			if !slices.Equal(statuses, tc.want) {
				t.Fatalf("statuses = %v, want %v", statuses, tc.want)
			}
			got := e.instance(birthPlanType).Answers
			if tc.want[1] == http.StatusOK && (got["music"] != loud || got[lightsField] != dim) {
				t.Fatalf("answers = %+v, want both saves", got)
			}
			if n := len(e.editDiffs()); n != tc.edits {
				t.Fatalf("%d edits recorded, want %d", n, tc.edits)
			}
		})
	}
}

func TestPatchInstanceHandler_ClearsAChoice(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(birthPlanType, `[{"id":"place","type":"single_select","label":"Place","options":["Home"],"order":0}]`, `{"place":"Home"}`)

	out := e.patchAnswers(birthPlanType, plans.AnswerChange{FieldID: placeField, Was: homeLocation, Answer: ""})
	e.patchAnswers(birthPlanType, plans.AnswerChange{FieldID: placeField, Was: homeLocation, Answer: []any{}})

	if len(out.Answers) != 0 {
		t.Fatalf("answers = %+v, want the choice cleared", out.Answers)
	}
}
