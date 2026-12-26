package carelength_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carelength"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// jscpd:ignore-start -- the env wrapper every Practice settings package's test writes over its own routes
type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, staff ...fixture.StaffOption) *env {
	t.Helper()
	if len(staff) == 0 {
		staff = []fixture.StaffOption{fixture.Owner(), fixture.StaffName("Renata Alvarez")}
	}
	return &env{fixture.NewScene(t, fixture.Routes(carelength.Mount), fixture.SignedInAs(staff...), fixture.WithEngagement(fixture.Kind(fixture.KindBirth)))}
}

func (e *env) url() string { return e.PracticeURL("/care-length") }

// jscpd:ignore-end

func (e *env) get() carelength.Response {
	e.T.Helper()
	return reqtest.Expect[carelength.Response](e.T, http.MethodGet, e.url(), http.StatusOK, e.SignedIn)
}

func (e *env) put(usual carelength.Usual) {
	e.T.Helper()
	reqtest.Expect[carelength.Response](e.T, http.MethodPut, e.url(), http.StatusOK, e.SignedIn,
		reqtest.JSON(usual))
}

func (e *env) careURL(engagementID string) string {
	return e.PracticeURL("/engagements/" + engagementID + "/care-length")
}

func (e *env) putCare(engagementID string, weeks int) {
	e.T.Helper()
	got := reqtest.Expect[carelength.EngagementLength](e.T, http.MethodPut, e.careURL(engagementID), http.StatusOK, e.SignedIn,
		reqtest.JSON(carelength.EngagementLength{CareWeeks: weeks}))
	if got.CareWeeks != weeks {
		e.T.Errorf("careWeeks = %d, want %d", got.CareWeeks, weeks)
	}
}

func (e *env) weeks(engagementID string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT `+carelength.WeeksExpr+` FROM engagements e JOIN practices p ON p.id = e.practice_id WHERE e.id = $1`, engagementID)
}

func (e *env) changes(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM activity WHERE practice_id = $1 AND action = $2`, e.Practice.ID, action)
}

const (
	usualChanged = "practice_care_length_changed"
	careChanged  = "care_length_changed"
)

func TestUsual_StartsAtSixAndTwelveAndSaysWhoChangedIt(t *testing.T) {
	e := newEnv(t)
	if got := e.get(); got != (carelength.Response{BirthWeeks: 6, PostpartumWeeks: 12}) {
		t.Fatalf("a new Practice's length = %+v, want 6 and 12 weeks and nobody's change", got)
	}

	e.put(carelength.Usual{BirthWeeks: 8, PostpartumWeeks: 26})
	e.put(carelength.Usual{BirthWeeks: 8, PostpartumWeeks: 26})

	out := e.get()
	if out.BirthWeeks != 8 || out.PostpartumWeeks != 26 {
		t.Errorf("length = %+v, want 8 and 26 weeks", out.Usual)
	}
	if out.LastChanged == nil || !strings.HasPrefix(out.LastChanged.By, "Renata") {
		t.Errorf("lastChanged = %+v, want Renata", out.LastChanged)
	}
	if got := e.changes(usualChanged); got != 1 {
		t.Errorf("changes recorded = %d, want 1", got)
	}
}

func TestEngagement_FollowsThePracticeUntilItHasItsOwn(t *testing.T) {
	e := newEnv(t)
	postpartum := e.AnotherEngagement(fixture.Kind(fixture.KindPostpartum)).ID
	e.put(carelength.Usual{BirthWeeks: 8, PostpartumWeeks: 26})
	if birth, after := e.weeks(e.Engagement.ID), e.weeks(postpartum); birth != 8 || after != 26 {
		t.Fatalf("weeks = %d and %d, want the Practice's 8 and 26", birth, after)
	}

	e.putCare(e.Engagement.ID, 8)
	if got := e.changes(careChanged); got != 0 {
		t.Errorf("the length it already had recorded %d changes, want none", got)
	}
	e.putCare(e.Engagement.ID, 30)
	e.putCare(e.Engagement.ID, 30)
	e.put(carelength.Usual{BirthWeeks: 4, PostpartumWeeks: 20})

	if got := e.weeks(e.Engagement.ID); got != 30 {
		t.Errorf("weeks = %d, want its own 30", got)
	}
	if got := e.changes(careChanged); got != 1 {
		t.Errorf("changes recorded = %d, want 1", got)
	}
}

func TestRefusals(t *testing.T) {
	e := newEnv(t)
	both := reqtest.Expect[apierr.APIError](t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, reqtest.JSON(carelength.Usual{PostpartumWeeks: 53}))
	if both.Details["birthWeeks"] != carelength.MsgBirthWeeksRange || both.Details["postpartumWeeks"] != carelength.MsgPostpartumWeeksRange {
		t.Errorf("details = %+v, want both named", both.Details)
	}
	one := reqtest.Expect[apierr.APIError](t, http.MethodPut, e.careURL(e.Engagement.ID), http.StatusBadRequest, e.SignedIn, reqtest.JSON(carelength.EngagementLength{}))
	if one.Details["careWeeks"] != carelength.MsgCareWeeksRange {
		t.Errorf("details = %+v, want careWeeks named", one.Details)
	}
	for _, url := range []string{e.url(), e.careURL(e.Engagement.ID)} {
		reqtest.Expect[apierr.APIError](t, http.MethodPut, url, http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	}

	other := newEnv(t)
	reqtest.Expect[apierr.APIError](t, http.MethodPut, e.careURL(other.Engagement.ID), http.StatusNotFound, e.SignedIn, reqtest.JSON(carelength.EngagementLength{CareWeeks: 8}))
}

func TestADoulaIsRefused(t *testing.T) {
	e := newEnv(t, fixture.Doula())
	reqtest.Expect[apierr.APIError](t, http.MethodGet, e.url(), http.StatusForbidden, e.SignedIn)
	reqtest.Expect[apierr.APIError](t, http.MethodPut, e.url(), http.StatusForbidden, e.SignedIn, reqtest.JSON(carelength.Usual{BirthWeeks: 6, PostpartumWeeks: 6}))
	reqtest.Expect[apierr.APIError](t, http.MethodPut, e.careURL(e.Engagement.ID), http.StatusForbidden, e.SignedIn, reqtest.JSON(carelength.EngagementLength{CareWeeks: 8}))
}
