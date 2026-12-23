package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/visit"
)

func (e *env) setPlace(visitID string, to visit.Place) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET place = NULLIF($1, '') WHERE id = $2`, to, visitID)
}

func TestEveryPayerAClaimReachesTakesEveryPlace(t *testing.T) {
	for _, p := range payerrates.Must().Payers {
		if p.Clearinghouse == nil {
			continue
		}
		for _, place := range visit.Places() {
			if _, ok := p.PlaceFor(string(place)); !ok {
				t.Errorf("%s does not say how it takes a Visit at %s", p.ID, place)
			}
		}
	}
}

func TestDraft_WhereTheVisitHappenedGivesThePlaceAndTheModifier(t *testing.T) {
	cases := map[visit.Place]struct{ code, modifier string }{
		visit.PlaceHome: {"12", ""}, visit.PlaceOffice: {"11", ""}, visit.PlaceHospital: {"21", ""}, visit.PlaceHospitalNotAdmitted: {"22", ""},
		visit.PlaceBirthCenter: {"25", ""}, visit.PlaceElsewhere: {"99", ""},
		visit.PlaceVideoHome: {"10", "95"}, visit.PlaceVideoAway: {"02", "95"}, visit.PlacePhoneHome: {"10", "93"}, visit.PlacePhoneAway: {"02", "93"},
	}
	e := newEnv(t)
	e.consent(visitDay)
	for place, want := range cases {
		id := e.visit(visitDay, 45)
		e.setPlace(id, place)

		v := e.draft(id)

		if slices.Contains(codes(v), claim.CodePlaceNotPaid) || slices.Contains(codes(v), claim.CodeVisitChanged) {
			t.Errorf("%s: problems = %+v", place, v.Problems)
		}
		if l := v.Lines[0]; l.PlaceOfService != want.code || strings.Join(l.Modifiers, " ") != want.modifier {
			t.Errorf("%s: line has place %s and modifiers %v, want %+v", place, l.PlaceOfService, l.Modifiers, want)
		}
		byPhone := slices.ContainsFunc(v.Warnings, func(w string) bool { return strings.Contains(w, "by phone") })
		if byPhone != (want.modifier == "93") {
			t.Errorf("%s: warnings = %v", place, v.Warnings)
		}
	}
}

func TestDraft_APhoneWarningShowsOnceForTwoLines(t *testing.T) {
	e := newEnv(t)
	first, second := e.visit(visitDay, 45), e.visit(dayBefore, 45)
	e.setPlace(first, visit.PlacePhoneHome)
	e.setPlace(second, visit.PlacePhoneAway)

	if v := e.draft(first, second); len(v.Warnings) != 3 {
		t.Fatalf("warnings = %v", v.Warnings)
	}
}

func TestDraft_AVisitThatDoesNotSayWhereIsRefusedAndABlockedLineSaysWhereToAddIt(t *testing.T) {
	e := newEnv(t)
	id := e.visit(visitDay, 45)
	e.setPlace(id, "")
	if got := e.visitOptions()[0]; got.Pickable || got.ReasonCode != claim.ReasonNoPlace || got.Reason == nil || !strings.Contains(*got.Reason, "under Visits") {
		t.Fatalf("offered as %+v", got)
	}
	e.draftRefused(http.StatusConflict, id)

	e.setPlace(id, visit.PlaceHome)
	v := e.draft(id)
	e.setPlace(id, "")
	e.wantCodes(e.read(v.ClaimID), string(claim.ReasonNoPlace))
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
}

func TestRefill_AVisitMovedToVideoChangesTheLinesPlaceAndModifier(t *testing.T) {
	e := newEnv(t)
	id := e.visit(visitDay, 45)
	v := e.draft(id)

	e.setPlace(id, visit.PlaceVideoAway)
	stale := e.read(v.ClaimID)
	e.wantCodes(stale, claim.CodeVisitChanged)
	e.consent(visitDay)
	if want := "The Visit now bills as T1032 95, Z32.2, on Mar 10, 2027, place 02. Update this line from the Visit"; stale.Problems[0].Text != want {
		t.Fatalf("text = %q", stale.Problems[0].Text)
	}
	e.refill(v, 0, http.StatusOK)

	got := e.read(v.ClaimID)
	e.wantCodes(got)
	if l := got.Lines[0]; l.PlaceOfService != "02" || !slices.Equal(l.Modifiers, []string{"95"}) {
		t.Fatalf("line = %+v", l)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	if l := e.lastSubmission().Lines[0]; l.PlaceOfService != "02" || !slices.Equal(l.Modifiers, []string{"95"}) {
		t.Fatalf("sent line = %+v", l)
	}
}

func TestDraft_ABirthByVideoOrPhoneIsBlockedWithNewYorksException(t *testing.T) {
	e := newEnv(t)
	e.consent(visitDay)
	e.endPregnancy(visitDay)
	id := e.visit(visitDay, 300)
	e.setPlace(id, visit.PlaceVideoHome)
	v := e.draft(id)
	e.attest(v, 0)

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodePlaceNotPaid)
	if p := got.Problems[0]; p.Overridable || !strings.Contains(p.Text, "precipitous birth") {
		t.Fatalf("problem = %+v", p)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
}

func TestEditLine_ACorrectionTakesAnyPlaceThePayersFileNames(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.consent(visitDay)
	draft := e.correct(paid.ClaimID)
	if want := []string{"02", "10", "11", "12", "21", "22", "25", "99"}; draft.Correction == nil || !slices.Equal(draft.Correction.PlacesOfService, want) {
		t.Fatalf("correction = %+v, want %v", draft.Correction, want)
	}
	for _, place := range []string{"02", "10"} {
		e.editLine(paid.ClaimID, draft.Lines[0].LineID, http.StatusOK, claim.LineEdit{PlaceOfService: &place})
		got := e.read(paid.ClaimID)
		if got.Lines[0].PlaceOfService != place {
			t.Fatalf("place = %s, want %s", got.Lines[0].PlaceOfService, place)
		}
		e.wantCodes(got)
	}
}
