package assistant_test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/suggestion"
	"doula-cloud/api/internal/templatefield"
)

const (
	pathTerms    = "/contract-template"
	pathCarePlan = "/plan-templates/care_plan"

	logTerms     = "practice_contract_terms_changed"
	logQuestions = "care_plan_questions_changed"

	oldTerms = "The old terms."
	newTerms = "The new terms, for {{client_name}}."
)

type left struct {
	Saved bool   `json:"saved"`
	Page  string `json:"page"`
}

func (e env) seedTerms() {
	e.T.Helper()
	e.Exec(`INSERT INTO contract_templates (practice_id, prose) VALUES ($1, $2)`, e.Practice.ID, oldTerms)
}

func (e env) termsNow() string {
	e.T.Helper()
	return reqtest.Expect[contracts.TemplateResponse](e.T, http.MethodGet, e.PracticeURL(pathTerms), http.StatusOK, e.SignedIn).Prose
}

func TestSuggestTerms_ChangeNothingUntilAPersonSavesThem(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.StaffName(maya)))
	e.seedTerms()
	token := e.connected(e.SignedIn).Access

	answered[left](e, token, toolSuggest, map[string]any{fieldTerms: "A first try."})
	got := answered[left](e, token, toolSuggest, map[string]any{fieldTerms: "  " + newTerms + "\n"})
	if got.Saved || got.Page != origin+"/practices/"+e.Practice.ID+"/settings/suggestions/contract_terms" {
		t.Errorf("answer = %+v, want not saved and the page to read it on", got)
	}
	if now := e.termsNow(); now != oldTerms || len(e.logged(logTerms)) != 0 {
		t.Fatalf("the terms are %q before anyone saved", now)
	}
	if read := answered[struct {
		Terms string `json:"terms"`
	}](e, token, toolTerms, nil); read.Terms != oldTerms {
		t.Errorf("the assistant reads %q, want what is in use", read.Terms)
	}

	waiting := e.suggestions(e.SignedIn)
	if len(waiting) != 1 || waiting[0].Terms != newTerms || waiting[0].Target != suggestion.ContractTerms || waiting[0].Assistant != claude ||
		waiting[0].SuggestedBy != maya || !waiting[0].SuggestedAt.Equal(morning) {
		t.Fatalf("waiting = %+v, want the newest alone", waiting)
	}

	save := reqtest.JSON(map[string]string{fieldProse: waiting[0].Terms, "suggestionId": waiting[0].ID})
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathTerms), http.StatusOK, e.SignedIn, save)
	if now := e.termsNow(); now != newTerms {
		t.Errorf("the terms are %q after saving", now)
	}
	if log := e.logged(logTerms); len(log) != 1 || log[0][keyAssistant] != claude || log[0]["before"] != oldTerms || log[0]["after"] != newTerms {
		t.Errorf("logged = %v, want one change that came through claude", log)
	}
	if left := e.suggestions(e.SignedIn); len(left) != 0 {
		t.Errorf("still waiting: %+v", left)
	}
	if refusal := apierrtest.Expect(t, http.MethodPut, e.PracticeURL(pathTerms), http.StatusConflict, e.SignedIn, save); refusal.Message != suggestion.MsgGone {
		t.Errorf("saving it again = %+v", refusal)
	}

	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathTerms), http.StatusOK, e.SignedIn, reqtest.JSON(map[string]string{fieldProse: "By hand."}))
	if log := e.logged(logTerms); len(log) != 2 || log[1][keyAssistant] != nil {
		t.Errorf("logged = %v, want the second to name no assistant", log)
	}
}

func TestSuggestTerms_RefusesABlankToFillIn(t *testing.T) {
	e := newEnv(t)
	token := e.connected(e.SignedIn).Access
	e.requireToolRefusal(token, toolSuggest, map[string]any{fieldTerms: " "}, "Write your terms.")
	e.requireToolRefusal(token, toolSuggest, map[string]any{fieldTerms: "## Fees\n\nYou pay [amount]."}, "Fill in [amount] under Fees.")
}

func TestSuggestTerms_AnAdminsAssistantSuggestsAndTheAdminDiscards(t *testing.T) {
	e := newEnv(t)
	dee := e.As(e.Colleague(fixture.Admin()))
	answered[left](e, e.connected(dee).Access, toolSuggest, map[string]any{fieldTerms: newTerms})

	waiting := e.suggestions(dee)
	if len(waiting) != 1 || waiting[0].Terms != newTerms {
		t.Fatalf("waiting = %+v, want the Admin's own suggestion", waiting)
	}
	path := e.PracticeURL("/suggestions/contract_terms/" + waiting[0].ID)
	reqtest.ExpectStatus(t, http.MethodDelete, path, http.StatusForbidden, e.As(e.Colleague(fixture.Doula())))
	reqtest.ExpectStatus(t, http.MethodDelete, path, http.StatusNoContent, dee)
	if left := e.suggestions(dee); len(left) != 0 {
		t.Errorf("still waiting: %+v", left)
	}
}

func TestSuggestQuestions_KeepAQuestionsIDAndSaveUnderActivity(t *testing.T) {
	e := newEnv(t)
	kept := uuid.NewString()
	e.Exec(`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ($1, 'care_plan', jsonb_build_array(
		jsonb_build_object('id', $2::text, 'type', 'short_text', 'label', 'Old words', 'order', 0)))`, e.Practice.ID, kept)
	token := e.connected(e.As(e.Colleague(fixture.Admin()))).Access

	read := answered[struct {
		Questions []suggestion.Question `json:"questions"`
	}](e, token, toolQuestions, map[string]any{fieldPlan: carePlan}).Questions
	if len(read) != 1 || read[0].ID != kept || read[0].Label != "Old words" {
		t.Fatalf("questions = %+v", read)
	}
	answered[left](e, token, toolAsk, map[string]any{fieldPlan: carePlan, fieldQuestions: []map[string]any{
		{fieldType: "section_header", fieldLabel: "Your birth"},
		{"id": kept, fieldType: "short_text", fieldLabel: "New words"},
		{"id": kept, fieldType: "single_select", fieldLabel: "Where?", "options": []string{"Home", "Hospital"}},
	}})

	waiting := e.suggestions(e.SignedIn)[0]
	fields := make([]plans.Field, len(waiting.Questions))
	ids := map[string]bool{}
	for i, q := range waiting.Questions {
		fields[i] = plans.Field{ID: q.ID, Type: q.Type, Label: q.Label, Options: q.Options}
		ids[q.ID] = true
	}
	if len(ids) != 3 || fields[1].ID != kept || fields[2].Type != templatefield.SingleSelect || len(fields[2].Options) != 2 {
		t.Fatalf("waiting = %+v, want one question kept and two new", waiting.Questions)
	}

	save := reqtest.JSON(plans.TemplateRequest{PlanType: plans.CarePlan, Fields: fields, SuggestionID: waiting.ID})
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL("/plan-templates/birth_plan"), http.StatusConflict, e.SignedIn, save)
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathCarePlan), http.StatusOK, e.SignedIn, save)
	if log := e.logged(logQuestions); len(log) != 1 || log[0][keyAssistant] != claude {
		t.Errorf("logged = %v, want one change that came through claude", log)
	}
}

func TestSuggestQuestions_RefusesWhatThePlanWould(t *testing.T) {
	e := newEnv(t)
	token := e.connected(e.SignedIn).Access
	e.requireToolRefusal(token, toolQuestions, map[string]any{fieldPlan: "visit_plan"}, "The plan is care_plan or birth_plan.")
	e.requireToolRefusal(token, toolAsk, map[string]any{fieldPlan: "visit_plan", fieldQuestions: []any{}}, "The plan is care_plan or birth_plan.")
	e.requireToolRefusal(token, toolAsk, map[string]any{fieldPlan: carePlan, fieldQuestions: []any{}}, "Give the whole list of questions.")
	e.requireToolRefusal(token, toolAsk, map[string]any{fieldPlan: carePlan, fieldQuestions: []map[string]any{{fieldType: "essay", fieldLabel: "Why?"}}}, "There's no kind of question named essay")
}
