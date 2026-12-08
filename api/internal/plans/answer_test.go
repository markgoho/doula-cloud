package plans_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const homeLocation = "Home"

const twoQuestionFields = `[
	{"id":"name","type":"short_text","label":"Name","order":0},
	{"id":"heading","type":"section_header","label":"Section","order":1},
	{"id":"location","type":"single_select","label":"Planned birth location","options":["Home","Hospital"],"order":2}
]`

func (e *env) answerURL(planType, fieldID string) string {
	return e.instanceURL(planType, "/answers/"+fieldID)
}

func (e *env) putAnswer(planType, fieldID string, body string, want int) plans.InstanceResponse {
	e.T.Helper()
	return reqtest.Expect[plans.InstanceResponse](e.T, http.MethodPut, e.answerURL(planType, fieldID), want, e.SignedIn, reqtest.RawJSON([]byte(body)))
}

func TestPutAnswerHandler_RefusesWhatItCannotReach(t *testing.T) {
	e := newEnv(t)

	e.refusesEngagementsItCannotReach(http.MethodPut, carePlanType, "/answers/name", reqtest.RawJSON([]byte(`{"answer":"x"}`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.answerURL(notAPlanType, "name"), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{"answer":"x"}`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.answerURL(carePlanType, "name"), http.StatusNotFound, e.SignedIn, reqtest.RawJSON([]byte(`{"answer":"x"}`)))
}

func TestPutAnswerHandler_Refusals(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(carePlanType, twoQuestionFields, `{}`)

	reqtest.ExpectStatus(t, http.MethodPut, e.answerURL(carePlanType, "name"), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("not json")))
	e.putAnswer(carePlanType, "nope", `{"answer":"x"}`, http.StatusBadRequest)
	e.putAnswer(carePlanType, "heading", `{"answer":"x"}`, http.StatusBadRequest)
	e.putAnswer(carePlanType, "location", `{"answer":"Car"}`, http.StatusBadRequest)
	e.putAnswer(carePlanType, "name", `{"answer":5}`, http.StatusBadRequest)
}

// TestPutAnswerHandler_KeepsTheOtherAnswers is #3032's BFF rule: saving one
// question leaves every other answer as the row holds it, which the whole-set
// PUT cannot promise to a Staff member whose screen read the plan before a
// colleague saved another question.
func TestPutAnswerHandler_KeepsTheOtherAnswers(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(carePlanType, twoQuestionFields, `{"name":"Jamie"}`)

	out := e.putAnswer(carePlanType, "location", `{"answer":"Home"}`, http.StatusOK)
	if out.Answers["name"] != jamieAnswer || out.Answers["location"] != homeLocation {
		t.Fatalf("answers = %+v, want name kept and location set", out.Answers)
	}
	if got := e.instance(carePlanType).Answers; got["name"] != jamieAnswer || got["location"] != homeLocation {
		t.Fatalf("stored answers = %+v, want both", got)
	}
	if out.LastEdited == nil || out.LastEdited.By != e.Staff.Name {
		t.Fatalf("lastEdited = %+v, want the saving Staff member", out.LastEdited)
	}
}

func TestPutAnswerHandler_NullClearsTheAnswer(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(carePlanType, twoQuestionFields, `{"name":"Jamie","location":"Home"}`)

	out := e.putAnswer(carePlanType, "name", `{"answer":null}`, http.StatusOK)
	if _, kept := out.Answers["name"]; kept || out.Answers["location"] != homeLocation {
		t.Fatalf("answers = %+v, want name cleared and location kept", out.Answers)
	}
	out = e.putAnswer(carePlanType, "location", `{}`, http.StatusOK)
	if len(out.Answers) != 0 {
		t.Fatalf("answers = %+v, want none: a body without an answer clears it", out.Answers)
	}
}

// TestPutAnswerHandler_RecordsWhichQuestionChanged proves the ledger row
// names the plan and the question but not the answer's text, and that a save
// which changes nothing records nothing.
func TestPutAnswerHandler_RecordsWhichQuestionChanged(t *testing.T) {
	e := newEnv(t)
	e.seedInstance(carePlanType, twoQuestionFields, `{}`)
	rows := func() []string {
		return testdb.Column[string](t, e.DB.Admin,
			`SELECT diff::text FROM activity WHERE subject_kind = 'engagement' AND subject_id = $1 AND action = 'care_plan_edited'`, e.Engagement.ID)
	}

	e.putAnswer(carePlanType, "name", `{"answer":"Jamie"}`, http.StatusOK)
	got := rows()
	if len(got) != 1 {
		t.Fatalf("edit rows = %q, want one", got)
	}
	for _, want := range []string{`"fieldId": "name"`, `"question": "Name"`, `"planType": "care_plan"`} {
		if !strings.Contains(got[0], want) {
			t.Errorf("diff = %s, want it to carry %s", got[0], want)
		}
	}
	if strings.Contains(got[0], jamieAnswer) {
		t.Errorf("diff = %s, want the answer's text kept out of the ledger", got[0])
	}

	e.putAnswer(carePlanType, "name", `{"answer":"Jamie"}`, http.StatusOK)
	if got := rows(); len(got) != 1 {
		t.Fatalf("a repeat save left %d rows, want still 1", len(got))
	}
}

func TestPutAnswerHandler_ClientAcknowledgmentFollowsTheAnswers(t *testing.T) {
	e := newEnv(t)
	e.seedBirthPlan()
	e.setAcknowledged(birthPlanType)

	out := e.putAnswer(birthPlanType, "location", `{"answer":"Home"}`, http.StatusOK)
	if out.ClientAcknowledgedAt != nil {
		t.Fatalf("clientAcknowledgedAt = %v, want cleared by a changed answer", out.ClientAcknowledgedAt)
	}
}
