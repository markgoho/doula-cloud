package oncall_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
)

const (
	emptyRangeQuery = "?from=2026-12-01&to=2026-12-10"
	soonerBirthDue  = "2027-01-10"
	laterBirthDue   = "2027-02-20"
)

func readAs(e rosterEnv, query string) oncall.RosterResponse {
	return reqtest.Expect[oncall.RosterResponse](e.T, http.MethodGet, e.PracticeURL("/on-call"+query), http.StatusOK, e.As(e.Employee))
}

func windowStartOf(t *testing.T, e rosterEnv, id string) string {
	t.Helper()
	got := readAs(e, "?from=2026-12-01&to=2027-03-01")
	return rowOf(t, got, id).Window.Start
}

func TestRoster_AnEmptyRangeNamesTheNextBirthAndTheDayItsOnCallDaysBegin(t *testing.T) {
	e := newRosterEnv(t)
	later := e.birthDue("Lara Later", laterBirthDue, e.Employee)
	sooner := e.birthDue("Sasha Sooner", soonerBirthDue, e.Employee)

	got := readAs(e, emptyRangeQuery)

	if len(got.Windows) != 0 {
		t.Fatalf("windows = %v, want an empty range", windowIDs(got))
	}
	want := oncall.NextBirth{EngagementID: sooner.ID, ClientName: "Sasha Sooner", From: windowStartOf(t, e, sooner.ID)}
	if got.NextBirth == nil || *got.NextBirth != want {
		t.Errorf("nextBirth = %+v, want %+v", got.NextBirth, want)
	}
	if windowStartOf(t, e, later.ID) <= want.From {
		t.Errorf("the later birth starts %s, not after the sooner one's %s", windowStartOf(t, e, later.ID), want.From)
	}
}

func TestRoster_NamesNoNextBirthWhereTheRangeHoldsOneOrNoneComesLater(t *testing.T) {
	e := newRosterEnv(t)

	if got := readAs(e, "?from=2026-10-10&to=2026-10-20"); len(got.Windows) == 0 || got.NextBirth != nil {
		t.Errorf("a range with births: windows = %d, nextBirth = %+v, want births and no next", len(got.Windows), got.NextBirth)
	}
	if got := readAs(e, emptyRangeQuery); len(got.Windows) != 0 || got.NextBirth != nil {
		t.Errorf("an empty range with nothing after it: windows = %d, nextBirth = %+v, want neither", len(got.Windows), got.NextBirth)
	}
}

func TestRoster_NamesNoNextBirthUnderNeedingCoverWhichAnswersAboutOtherDays(t *testing.T) {
	e := newRosterEnv(t)
	e.birthDue("Lara Later", laterBirthDue, e.Employee)

	got := readAs(e, emptyRangeQuery+"&cover=needed")

	if got.NextBirth != nil {
		t.Errorf("nextBirth = %+v under cover=needed, want none", got.NextBirth)
	}
}

func TestRoster_TheNextBirthFollowsTheDoulaAskedFor(t *testing.T) {
	e := newRosterEnv(t)
	e.birthDue("Sasha Sooner", soonerBirthDue, e.Employee)
	other := fixture.Staff(t, e.DB, e.Practice)
	theirs := e.birthDue("Tori Theirs", laterBirthDue, other)

	got := readAs(e, emptyRangeQuery+"&staffId="+other.ID)

	if got.NextBirth == nil || got.NextBirth.EngagementID != theirs.ID {
		t.Errorf("nextBirth = %+v, want the birth that Doula is on", got.NextBirth)
	}

	either := readAs(e, emptyRangeQuery+"&staffId="+other.ID+","+e.Employee.ID)

	if either.NextBirth == nil || either.NextBirth.ClientName != "Sasha Sooner" {
		t.Errorf("nextBirth = %+v, want the sooner of the two Doulas' births", either.NextBirth)
	}
}

func TestRoster_TheNextBirthOfADoulaWhoTakesOverLaterStartsOnHerOwnDay(t *testing.T) {
	e := newRosterEnv(t)
	other := fixture.Staff(t, e.DB, e.Practice)
	handoff := e.birthDue("Hana Handoff", "2026-12-20", e.Employee, other)
	e.stretch(handoff.ID, other.ID, "2026-12-15", "")

	got := readAs(e, emptyRangeQuery+"&staffId="+other.ID)

	if got.NextBirth == nil || got.NextBirth.EngagementID != handoff.ID || got.NextBirth.From != "2026-12-15" {
		t.Errorf("nextBirth = %+v, want the handoff birth from her own day, 2026-12-15", got.NextBirth)
	}
}

func TestRoster_AContractorsNextBirthIsOneOfHerOwn(t *testing.T) {
	e := newRosterEnv(t)
	e.birthDue("Lara Later", laterBirthDue, e.Employee)
	url := e.rosterURL("2026-12-01", "2026-12-10")
	asContractor := e.As(e.Contractor)

	body := string(reqtest.ExpectBody(t, http.MethodGet, url, http.StatusOK, asContractor))
	if strings.Contains(body, "Lara") || strings.Contains(body, "nextBirth") {
		t.Errorf("the contractor's roster carries a birth that is not hers: %s", body)
	}

	hers := e.birthDue("Cora Hers", soonerBirthDue, e.Contractor)
	got := reqtest.Expect[oncall.RosterResponse](t, http.MethodGet, url, http.StatusOK, asContractor)
	if got.NextBirth == nil || got.NextBirth.EngagementID != hers.ID {
		t.Errorf("nextBirth = %+v, want her own birth", got.NextBirth)
	}
}
