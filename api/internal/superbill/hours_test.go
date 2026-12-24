package superbill_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const (
	dayRate       = 4500
	nightRate     = 5500
	hoursHeading  = "Hours"
	givenLabel    = "Hours given"
	rateLabel     = "Contract rate"
	lengthPrefix  = "Length of visit: "
	birthPrefix   = "Date of the birth: "
	fourHours     = "4 hours"
	gapNoLength   = "No length recorded for this Visit"
	lossOutcome   = "loss"
	livingOutcome = "live_birth"
)

// worked is a Visit at a time on a March 2027 day, in New York, minutes long;
// 0 leaves the length out.
func (e *env) worked(day, hour, minutes int) string {
	e.T.Helper()
	id := e.visitAt(time.Date(2027, 3, day, hour+5, 0, 0, 0, time.UTC))
	if minutes > 0 {
		e.Exec(`UPDATE visits SET duration_minutes = $2 WHERE id = $1`, id, minutes)
	}
	return id
}

func (e *env) outcome(outcome string) {
	e.T.Helper()
	e.DB.ExecCorrectingOutcome(e.T, `UPDATE engagements SET birth_outcome = $1::birth_outcome, pregnancy_ended_on = $2 WHERE id = $3`, outcome, firstDay, e.Engagement.ID)
}

type choices struct{ price, hours, birthDate bool }

// charging turns a draft's lines into requests that charge 1000 each.
func charging(draft superbill.DraftView) []superbill.LineRequest {
	lines := make([]superbill.LineRequest, len(draft.Lines))
	for i, l := range draft.Lines {
		units := 1
		lines[i] = superbill.LineRequest{
			VisitID: l.VisitID, ServiceDate: l.ServiceDate, ServiceType: l.ServiceType, ProcedureCode: l.ProcedureCode, Units: &units,
			PlaceOfService: l.PlaceOfService, DiagnosisCode: l.DiagnosisCode, ChargeCents: 1000, StaffID: l.StaffID,
		}
	}
	return lines
}

func (e *env) choosing(id string, c choices, lines ...superbill.LineRequest) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodPut, e.linesURL(id), http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: lines, IncludeContractPrice: c.price, IncludeHours: c.hours, IncludeBirthDate: c.birthDate}))
}

func (e *env) draftChoosing(c choices) superbill.DraftView {
	e.T.Helper()
	draft := e.startDraft()
	return e.choosing(draft.SuperbillID, c, charging(draft)...)
}

// byTheHour is an Engagement in New York with a live birth, a signed Contract
// for 24 hours daytime and 8 overnight at two rates, and $400 paid.
func byTheHour(t *testing.T) *env {
	t.Helper()
	e := newPortalEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	e.outcome(livingOutcome)
	e.sellHours(1440, 480, dayRate, nightRate)
	return e
}

func (e *env) sellHours(minutes int64, overnightMinutes, hourly, overnightHourly any) {
	e.T.Helper()
	testdb.SeedSignedHours(e.T, e.DB, e.Engagement.ID, minutes, overnightMinutes, hourly, overnightHourly)
	e.byHand("check", 40000, firstDay)
}

func term(label, value string) carehours.Term { return carehours.Term{Label: label, Value: value} }

func wantTerms(t *testing.T, got superbill.HoursView, want ...carehours.Term) {
	t.Helper()
	if !slices.Equal(got.Terms, want) {
		t.Fatalf("terms = %+v, want %+v", got.Terms, want)
	}
}

func hoursPrinted(lines []string) []string {
	return slices.DeleteFunc(slices.Clone(lines), func(l string) bool {
		return l != hoursHeading && !strings.HasPrefix(l, givenLabel) && !strings.HasPrefix(l, rateLabel) &&
			!strings.HasPrefix(l, lengthPrefix) && !strings.HasPrefix(l, birthPrefix) && !strings.Contains(l, "an hour")
	})
}

func TestHours_AreOffUntilChosen(t *testing.T) {
	e := byTheHour(t)
	e.worked(5, 10, 240)

	draft := e.draftChoosing(choices{})
	if draft.IncludeHours || draft.IncludeBirthDate || !draft.Hours.HasRate || draft.BirthDate == nil {
		t.Fatalf("draft = %+v, want the hours, the rate and the date offered and none chosen", draft)
	}
	wantTerms(t, draft.Hours, term(givenLabel, fourHours+", daytime"), term(rateLabel, "$45.00 an hour, daytime"))
	got := e.issue(draft.SuperbillID)

	if got.IncludeHours || got.IncludeBirthDate || got.BirthDate != nil || got.Hours.HasRate || len(got.Hours.Terms) != 0 {
		t.Fatalf("issued = %+v, want none of them", got)
	}
	if lines := hoursPrinted(e.pdfLines(draft.SuperbillID)); len(lines) != 0 {
		t.Fatalf("the PDF prints %q", lines)
	}
	if diff := e.latestDiff("superbill_issued"); diff["hoursPrinted"] != nil || diff["birthDatePrinted"] != nil {
		t.Fatalf("Activity = %v, want nothing nobody chose", diff)
	}
}

func TestHours_ArePrintedApartFromTheChargesAndFrozenAtIssue(t *testing.T) {
	e := byTheHour(t)
	day, night := e.worked(5, 10, 240), e.worked(6, 22, 480)
	e.worked(8, 10, 100)
	draft := e.draftChoosing(choices{hours: true, birthDate: true})
	given := term(givenLabel, "5 hours 40 minutes, daytime; 8 hours overnight")
	rate := term(rateLabel, "$45.00 an hour, daytime; $55.00 an hour overnight")
	wantTerms(t, draft.Hours, given, rate)

	issued := e.issue(draft.SuperbillID)

	wantTerms(t, issued.Hours, given, rate)
	if !issued.IncludeHours || !issued.IncludeBirthDate || issued.BirthDate == nil || *issued.BirthDate != firstDay {
		t.Fatalf("issued = %+v, want both choices kept", issued)
	}
	before := e.pdfLines(draft.SuperbillID)
	total := slices.Index(before, "Total paid for the whole course of care: $400.00")
	if total < 0 {
		t.Fatalf("no total in %q", before)
	}
	services := slices.Index(before, "Services")
	wantLines(t, before[services+1:services+2], birthPrefix+"Mar 1, 2027")
	wantLines(t, before[total+1:total+5], hoursHeading, "Hours given: "+given.Value, "Contract rate: "+rate.Value,
		"The Contract rate is not a charge. Each charge is on its own line under Services.")
	wantLines(t, slices.DeleteFunc(slices.Clone(before), func(l string) bool { return !strings.HasPrefix(l, lengthPrefix) }),
		lengthPrefix+"4 hours, daytime", lengthPrefix+"8 hours overnight", lengthPrefix+"1 hour 40 minutes, daytime")
	for _, product := range []string{"$255.00", "$440.00", "$695.00"} {
		if strings.Contains(strings.Join(before, "\n"), product) {
			t.Errorf("the PDF prints %s, the hours times the rate", product)
		}
	}
	if diff := e.latestDiff("superbill_issued"); diff["hoursPrinted"] != true || diff["birthDatePrinted"] != true {
		t.Fatalf("Activity = %v, want both named", diff)
	}

	e.Exec(`UPDATE visits SET duration_minutes = 60 WHERE id = $1`, day)
	e.Exec(`UPDATE visits SET recorded_overnight = false WHERE id = $1`, night)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
	e.outcome(lossOutcome)
	e.wantFrozenEverywhere(draft.SuperbillID, before)
	view := e.read(draft.SuperbillID)
	wantTerms(t, view.Hours, given, rate)
	if view.BirthDate == nil || *view.BirthDate != firstDay {
		t.Fatalf("issued view = %+v, want the date it was issued with", view)
	}
}

func TestHours_ARateIsPrintedOnlyWhereTheSignedContractHasOneThatIsTheClients(t *testing.T) {
	const given = fourHours
	for name, c := range map[string]struct {
		contract func(e *env)
		want     []carehours.Term
	}{
		"one rate reads neither daytime nor overnight": {
			func(e *env) { e.sellHours(1200, nil, dayRate, nil) },
			[]carehours.Term{term(givenLabel, given), term(rateLabel, "$45.00 an hour")},
		},
		"the Contract's rate, not the Practice's today": {func(e *env) {
			e.sellHours(1200, nil, dayRate, nil)
			e.Exec(`INSERT INTO practice_postpartum_hours (practice_id, hourly_cents) VALUES ($1, 9900)`, e.Practice.ID)
		}, []carehours.Term{term(givenLabel, given), term(rateLabel, "$45.00 an hour")}},
		"more was paid than the price": {func(e *env) {
			e.sellHours(60, nil, dayRate, nil)
		}, []carehours.Term{term(givenLabel, given), term(rateLabel, "$45.00 an hour")}},
		"hours included with a birth": {func(e *env) { e.sellHours(720, nil, nil, nil) }, []carehours.Term{term(givenLabel, given)}},
		"one flat price":              {func(e *env) { e.byHand("check", 40000, firstDay) }, []carehours.Term{term(givenLabel, given)}},
		"Medicaid is a Payer": {func(e *env) {
			e.sellHours(1200, nil, dayRate, nil)
			e.medicaid()
		}, []carehours.Term{term(givenLabel, given)}},
		"the money is on an earlier Contract": {func(e *env) {
			e.byHand("check", 40000, firstDay)
			e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
			testdb.SeedSignedHours(e.T, e.DB, e.Engagement.ID, 1200, nil, dayRate, nil)
		}, []carehours.Term{term(givenLabel, given)}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.outcome(livingOutcome)
			c.contract(e)
			e.worked(5, 10, 240)
			draft := e.draftChoosing(choices{hours: true})
			wantTerms(t, draft.Hours, c.want...)
			if draft.Hours.HasRate != (len(c.want) == 2) {
				t.Errorf("hasRate = %t beside %+v", draft.Hours.HasRate, c.want)
			}

			e.issue(draft.SuperbillID)

			printed := []string{lengthPrefix + given, hoursHeading}
			for _, w := range c.want {
				printed = append(printed, w.Label+": "+w.Value)
			}
			wantLines(t, slices.DeleteFunc(hoursPrinted(e.pdfLines(draft.SuperbillID)), func(l string) bool {
				return strings.HasSuffix(l, "under Services.")
			}), printed...)
		})
	}
}

func TestHours_CountOnlyThePostpartumVisitsOnTheDocument(t *testing.T) {
	e := byTheHour(t)
	e.worked(5, 10, 240)
	e.worked(8, 10, 120)
	prenatal := e.visitAt(time.Date(2027, 2, 20, 15, 0, 0, 0, time.UTC))
	e.Exec(`UPDATE visits SET duration_minutes = 60 WHERE id = $1`, prenatal)
	draft := e.startDraft()
	lines := charging(draft)

	got := e.choosing(draft.SuperbillID, choices{hours: true}, lines[0], lines[1])

	if lines[0].ServiceType != superbill.Prenatal {
		t.Fatalf("first line = %+v, want the prenatal Visit", lines[0])
	}
	wantTerms(t, got.Hours, term(givenLabel, "4 hours, daytime"), term(rateLabel, "$45.00 an hour, daytime"))

	e.issue(draft.SuperbillID)

	lengths := slices.DeleteFunc(e.pdfLines(draft.SuperbillID), func(l string) bool { return !strings.HasPrefix(l, lengthPrefix) })
	wantLines(t, lengths, lengthPrefix+"4 hours, daytime")
}

func TestHours_APostpartumLineWithNoneIsNamedAndStopsTheIssue(t *testing.T) {
	for name, c := range map[string]struct {
		line   func(e *env, line *superbill.LineRequest)
		detail string
	}{
		"no length recorded": {func(e *env, line *superbill.LineRequest) {
			e.Exec(`UPDATE visits SET duration_minutes = NULL WHERE id = $1`, *line.VisitID)
		}, gapNoLength},
		"no Visit": {func(_ *env, line *superbill.LineRequest) { line.VisitID = nil }, "Not from a Visit, so no hours"},
		"not a postpartum Visit": {func(e *env, line *superbill.LineRequest) {
			e.Exec(`UPDATE visits SET recorded_type = 'prenatal' WHERE id = $1`, *line.VisitID)
		}, "This Visit is not postpartum care on the record"},
	} {
		t.Run(name, func(t *testing.T) {
			e := byTheHour(t)
			e.worked(5, 10, 240)
			e.worked(8, 10, 120)
			draft := e.startDraft()
			lines := charging(draft)
			c.line(e, &lines[1])

			got := e.choosing(draft.SuperbillID, choices{hours: true}, lines...)

			if !got.IncludeHours || len(got.Hours.Terms) != 0 || len(got.Hours.Gaps) != 1 || got.Hours.Gaps[0].Line != 1 || got.Hours.Gaps[0].Detail != c.detail {
				t.Fatalf("hours = %+v, want line 1 named for %q and no total", got.Hours, c.detail)
			}
			status, body := e.issueWith(draft.SuperbillID, issueKey)
			refusal := readRefusal(t, body)
			if status != http.StatusConflict || refusal.Message != superbill.MsgHoursNotRecorded || refusal.Details["lines[1].visitId"] != c.detail {
				t.Fatalf("status %d refusal %+v, want 409 on lines[1]", status, refusal)
			}
			if view := e.read(draft.SuperbillID); view.Status != superbill.StatusDraft {
				t.Fatalf("status = %s, want it still a draft", view.Status)
			}
			e.choosing(draft.SuperbillID, choices{}, lines...)
			if issued := e.issueWithKey(draft.SuperbillID, otherKey); issued.Status != superbill.StatusIssued {
				t.Fatalf("status = %s, want it issued without the hours", issued.Status)
			}
		})
	}
}

func TestHours_ALineThatStopsBeingPostpartumTakesTheChoicesWithIt(t *testing.T) {
	e := byTheHour(t)
	e.worked(5, 10, 240)
	draft := e.startDraft()
	lines := charging(draft)
	lines[0].ServiceType = superbill.Prenatal

	got := e.choosing(draft.SuperbillID, choices{hours: true, birthDate: true}, lines...)

	if got.IncludeHours || got.IncludeBirthDate || len(got.Hours.Terms) != 0 || len(got.Hours.Gaps) != 0 {
		t.Fatalf("draft = %+v, want neither choice kept without a postpartum line", got)
	}
}

func TestBirthDate_IsPrintedOnItsOwn(t *testing.T) {
	e := byTheHour(t)
	e.worked(5, 10, 0)
	draft := e.draftChoosing(choices{birthDate: true})

	e.issue(draft.SuperbillID)

	wantLines(t, hoursPrinted(e.pdfLines(draft.SuperbillID)), birthPrefix+"Mar 1, 2027")
}

func TestBirthDate_IsNeitherOfferedNorPrintedWithoutALiveBirth(t *testing.T) {
	for _, outcome := range []string{lossOutcome, "unknown"} {
		t.Run(outcome, func(t *testing.T) {
			e := byTheHour(t)
			e.worked(5, 10, 240)
			chosen := e.draftChoosing(choices{birthDate: true})
			if !chosen.IncludeBirthDate {
				t.Fatal("the date was not kept while a live birth is recorded")
			}

			e.outcome(outcome)

			if view := e.read(chosen.SuperbillID); view.BirthDate != nil || view.IncludeBirthDate {
				t.Fatalf("view = %+v, want no date of birth", view)
			}
			e.issue(chosen.SuperbillID)
			text := pdftext.Text(reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(chosen.SuperbillID), e.SignedIn).Body)
			if strings.Contains(text, birthPrefix) {
				t.Fatalf("the PDF prints a date of the birth:\n%s", text)
			}

			e.worked(9, 10, 60)
			if saved := e.draftChoosing(choices{birthDate: true}); saved.IncludeBirthDate {
				t.Fatal("the date was chosen with no live birth recorded")
			}
			e.outcome(livingOutcome)
			drafted := testdb.Scalar[bool](t, e.DB.Admin, `SELECT include_birth_date FROM superbills WHERE status = 'draft'`)
			if drafted {
				t.Fatal("a choice nobody could make turned on when the outcome was corrected")
			}
		})
	}
}

func TestHours_TheDatabaseKeepsThemWithTheirChoiceAndFrozen(t *testing.T) {
	e := byTheHour(t)
	e.worked(5, 10, 240)
	draft := e.draftChoosing(choices{hours: true, birthDate: true})
	refused := func(statement string) { t.Helper(); e.databaseRefuses(draft.SuperbillID, statement) }
	refused(`UPDATE superbills SET contract_hourly_cents = 1 WHERE id = $1`)
	refused(`UPDATE superbills SET birth_date = '2027-03-01' WHERE id = $1`)
	refused(`UPDATE superbills SET status = 'issued' WHERE id = $1`)
	refused(`UPDATE superbill_lines SET visit_overnight = true WHERE superbill_id = $1`)
	refused(`UPDATE superbill_lines SET visit_minutes = 60, service_type = 'prenatal' WHERE superbill_id = $1`)

	e.issue(draft.SuperbillID)

	refused(`UPDATE superbills SET contract_hourly_cents = 9900 WHERE id = $1`)
	refused(`UPDATE superbills SET birth_date = '2027-03-02' WHERE id = $1`)
	refused(`UPDATE superbill_lines SET visit_minutes = 60 WHERE superbill_id = $1`)
}
