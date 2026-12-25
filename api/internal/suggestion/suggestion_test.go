package suggestion_test

import (
	"database/sql"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/suggestion"
	"doula-cloud/api/internal/templatefield"
	"doula-cloud/api/internal/testdb"
)

const (
	pathList        = "/suggestions"
	claude          = "claude"
	chatgpt         = "chatgpt"
	fieldProse      = "prose"
	fieldSuggestion = "suggestionId"
	newTerms        = "The new terms."
)

var (
	morning   = time.Date(2027, 1, 13, 15, 0, 0, 0, time.UTC)
	questions = []suggestion.Question{{ID: "11111111-1111-4111-8111-111111111111", Type: templatefield.ShortText, Label: "Who is with you?"}}
)

type env struct{ *fixture.Scene }

func newEnv(t *testing.T) env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		suggestion.Mount(g, ir)
		plans.Mount(g, ir, nil)
		contracts.Mount(g, ir, app, nil, nil, nil)
	}
	return env{fixture.NewScene(t, mount, fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Okonkwo")), fixture.At(morning))}
}

func (e env) leave(assistant string, target suggestion.Target, wording any) {
	e.T.Helper()
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))
	if err := suggestion.Leave(e.T.Context(), tx, e.Practice.ID, e.Staff.ID, assistant, target, wording); err != nil {
		e.T.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		e.T.Fatal(err)
	}
}

func (e env) waiting() []suggestion.Waiting {
	e.T.Helper()
	return reqtest.Expect[suggestion.ListResponse](e.T, http.MethodGet, e.PracticeURL(pathList), http.StatusOK, e.SignedIn).Items
}

func (e env) one(target suggestion.Target) suggestion.Waiting {
	e.T.Helper()
	for _, item := range e.waiting() {
		if item.Target == target {
			return item
		}
	}
	e.T.Fatalf("nothing is waiting for %s", target)
	return suggestion.Waiting{}
}

func TestList_HoldsTheNewestForEachTarget(t *testing.T) {
	e := newEnv(t)
	e.leave(claude, suggestion.ContractTerms, "A first try.")
	e.leave(chatgpt, suggestion.ContractTerms, newTerms)
	e.leave(claude, suggestion.CarePlan, questions)

	if got := e.waiting(); len(got) != 2 {
		t.Fatalf("waiting = %+v, want one for each target", got)
	}
	terms := e.one(suggestion.ContractTerms)
	if terms.Terms != newTerms || terms.Assistant != chatgpt || terms.SuggestedBy != "Maya Okonkwo" || terms.Questions != nil {
		t.Errorf("terms = %+v", terms)
	}
	if plan := e.one(suggestion.CarePlan); len(plan.Questions) != 1 || plan.Questions[0].Label != questions[0].Label || plan.Terms != "" {
		t.Errorf("plan = %+v", plan)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL(pathList), http.StatusForbidden, e.As(e.Colleague(fixture.Doula())))
}

func TestSave_TakesTheSuggestionOnce(t *testing.T) {
	e := newEnv(t)
	e.leave(claude, suggestion.ContractTerms, newTerms)
	save := reqtest.JSON(map[string]string{fieldProse: newTerms, fieldSuggestion: e.one(suggestion.ContractTerms).ID})
	path := e.PracticeURL("/contract-template")
	reqtest.ExpectStatus(t, http.MethodPut, path, http.StatusOK, e.SignedIn, save)
	if refusal := apierrtest.Expect(t, http.MethodPut, path, http.StatusConflict, e.SignedIn, save); refusal.Message != suggestion.MsgGone {
		t.Errorf("saving it again = %+v", refusal)
	}
	reqtest.ExpectStatus(t, http.MethodPut, path, http.StatusConflict, e.SignedIn, reqtest.JSON(map[string]string{fieldProse: newTerms, fieldSuggestion: "not an id"}))
	reqtest.ExpectStatus(t, http.MethodPut, path, http.StatusOK, e.SignedIn, reqtest.JSON(map[string]string{fieldProse: "By hand."}))
}

func TestDiscard_EndsTheSuggestionAndSaysWho(t *testing.T) {
	e := newEnv(t)
	dee := e.As(e.Colleague(fixture.Admin()))
	e.leave(claude, suggestion.ContractTerms, newTerms)
	e.leave(claude, suggestion.BirthPlan, questions)
	terms := e.one(suggestion.ContractTerms).ID

	reqtest.ExpectStatus(t, http.MethodDelete, e.PracticeURL("/suggestions/invoices/"+terms), http.StatusBadRequest, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, e.PracticeURL("/suggestions/contract_terms/"+terms), http.StatusForbidden, e.As(e.Colleague(fixture.Doula())))
	reqtest.ExpectStatus(t, http.MethodDelete, e.PracticeURL("/suggestions/contract_terms/"+terms), http.StatusNoContent, dee)
	reqtest.ExpectStatus(t, http.MethodDelete, e.PracticeURL("/suggestions/contract_terms/"+terms), http.StatusConflict, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, e.PracticeURL("/suggestions/birth_plan/"+e.one(suggestion.BirthPlan).ID), http.StatusNoContent, dee)

	said := testdb.Column[string](t, e.DB.Admin,
		`SELECT diff->>'target' || ' ' || (diff->>'assistant') FROM activity WHERE action = 'assistant_suggestion_discarded' ORDER BY diff->>'target'`)
	if len(said) != 2 || said[0] != "birth_plan claude" || said[1] != "contract_terms claude" {
		t.Errorf("logged = %v, want both and the assistant each came through", said)
	}
}

func TestRLS_SuggestionsFailClosed(t *testing.T) {
	e := newEnv(t)
	e.leave(claude, suggestion.ContractTerms, newTerms)
	testdb.RequireFailsClosed(t, e.DB, "assistant_suggestions")
}

func TestList_KeepsASuggestionWhoseAuthorDeletedTheirLogin(t *testing.T) {
	e := newEnv(t)
	dee := e.Colleague(fixture.Admin())
	e.leave(claude, suggestion.CarePlan, questions)
	e.Exec(`UPDATE assistant_suggestions SET staff_id = $1`, dee.ID)
	e.DeleteLogin(dee)
	if got := e.one(suggestion.CarePlan); got.SuggestedBy != activity.DepartedStaffName {
		t.Errorf("suggested by %q", got.SuggestedBy)
	}
}

// Someone typed the same words first. Who took the suggestion still shows.
func TestSave_RecordsASuggestionThatMatchesWhatIsInUse(t *testing.T) {
	e := newEnv(t)
	path := e.PracticeURL("/contract-template")
	reqtest.ExpectStatus(t, http.MethodPut, path, http.StatusOK, e.SignedIn, reqtest.JSON(map[string]string{fieldProse: newTerms}))
	e.leave(claude, suggestion.ContractTerms, newTerms)
	reqtest.ExpectStatus(t, http.MethodPut, path, http.StatusOK, e.SignedIn,
		reqtest.JSON(map[string]string{fieldProse: newTerms, fieldSuggestion: e.one(suggestion.ContractTerms).ID}))
	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = 'practice_contract_terms_changed' AND diff->>'assistant' = 'claude'`); n != 1 {
		t.Errorf("%d entries name the assistant, want 1", n)
	}
}
