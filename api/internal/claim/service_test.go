package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	dayBefore      = "2027-03-09"
	codeVisit      = "T1032"
	codeBirth      = "T1033"
	eveningBefore  = "2027-03-09 22:00"
	typeBirth      = "birth"
	typePrenatal   = "prenatal"
	typePostpartum = "postpartum"
)

// visitFrom seeds a Visit that started at a wall-clock time in New York, which
// it also makes the Practice's zone, so a midnight here is the Practice's.
func (e *env) visitFrom(wall string, minutes int) string {
	e.T.Helper()
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, started_at, duration_minutes)
		 VALUES ($1, $2, $3::timestamp AT TIME ZONE 'America/New_York', NULLIF($4, 0)) RETURNING id`, e.Engagement.ID, e.Staff.ID, wall, minutes)
}

func (e *env) setType(visitID, to string) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET recorded_type = $1 WHERE id = $2`, to, visitID)
}

func (e *env) refill(v claim.View, at, want int, opts ...reqtest.Option) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+v.Lines[at].LineID+"/from-visit", want, append([]reqtest.Option{e.SignedIn}, opts...)...)
}

func (e *env) attest(v claim.View, at int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+v.Lines[at].LineID+"/practitioner-attestation", http.StatusOK, e.SignedIn)
}

func TestDraft_WhatTheVisitsTimesBill(t *testing.T) {
	cases := map[string]struct {
		start                      string
		minutes                    int
		recorded                   string
		code, date, diagnosis, pos string
	}{
		"labor from 10pm, birth at 4am":         {eveningBefore, 360, "", codeBirth, visitDay, diagnosisPrenatal, "21"},
		"labor of 40 hours":                     {"2027-03-08 14:00", 2400, "", codeBirth, visitDay, diagnosisPrenatal, "21"},
		"an afternoon visit the day before":     {"2027-03-09 14:00", 60, "", codeVisit, dayBefore, diagnosisPrenatal, "12"},
		"a visit that ends at midnight":         {"2027-03-09 23:00", 60, "", codeVisit, dayBefore, diagnosisPrenatal, "12"},
		"a visit that ends 1 minute into it":    {"2027-03-09 23:00", 61, "", codeBirth, visitDay, diagnosisPrenatal, "21"},
		"the day of the birth":                  {"2027-03-10 02:00", 0, "", codeBirth, visitDay, diagnosisPrenatal, "21"},
		"false labor past midnight":             {eveningBefore, 180, typePrenatal, codeVisit, dayBefore, diagnosisPrenatal, "12"},
		"a visit after it, on the day of birth": {"2027-03-10 18:00", 45, typePostpartum, codeVisit, visitDay, postpartumDiagnosis, "12"},
		"a visit before it, on the birth day":   {"2027-03-10 08:00", 45, typePrenatal, codeVisit, visitDay, diagnosisPrenatal, "12"},
		"a birth said to be one":                {eveningBefore, 360, typeBirth, codeBirth, visitDay, diagnosisPrenatal, "21"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.endPregnancy(visitDay)
			id := e.visitFrom(c.start, c.minutes)
			if c.recorded != "" {
				e.setType(id, c.recorded)
			}
			if got := e.visitOptions()[0]; !got.Pickable || got.ServiceDate != c.date {
				t.Fatalf("offered as %+v, want %s", got, c.date)
			}

			v := e.draft(id)

			l := v.Lines[0]
			if l.ProcedureCode != c.code || l.ServiceDate != c.date || l.DiagnosisCode != c.diagnosis || l.PlaceOfService != c.pos {
				t.Fatalf("line = %+v", l)
			}
			ranOver := slices.ContainsFunc(v.Warnings, func(w string) bool {
				return strings.Contains(w, "carries the day of the birth, Mar 10, 2027")
			})
			if want := c.code == codeBirth && !strings.HasPrefix(c.start, visitDay); ranOver != want {
				t.Fatalf("warnings = %v, want the two days named: %v", v.Warnings, want)
			}
		})
	}
}

func TestDraft_ABirthPastMidnightIsPricedPeriodAndDeadlineByTheDayOfTheBirth(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	e.Exec(`UPDATE payer_periods SET effective_from = $1 WHERE engagement_id = $2`, visitDay, e.Engagement.ID)

	v := e.draft(e.visitFrom(eveningBefore, 360))

	e.wantCodes(v, claim.CodeBirthAttestationNeeded)
	if l := v.Lines[0]; *l.ExpectedCents != 67500 || *l.TimelyBy != timelyDay {
		t.Fatalf("line = %+v", l)
	}
}

func TestDraft_WhatTheVisitDoesNotSayIsRefusedAndSaidInThePicker(t *testing.T) {
	cases := map[string]struct {
		start    string
		minutes  int
		recorded string
		ended    string
		want     claim.ReasonCode
	}{
		"no length the evening before":   {eveningBefore, 0, "", visitDay, claim.ReasonNoLength},
		"no length three days before":    {"2027-03-07 10:00", 0, "", visitDay, claim.ReasonNoLength},
		"a birth with no length":         {eveningBefore, 0, typeBirth, visitDay, claim.ReasonNoLength},
		"a birth with no day recorded":   {eveningBefore, 360, typeBirth, "", claim.ReasonNoBirthDay},
		"a birth over before the day":    {eveningBefore, 60, typeBirth, visitDay, claim.ReasonNotBirthDay},
		"a birth that began after it":    {"2027-03-11 10:00", 60, typeBirth, visitDay, claim.ReasonNotBirthDay},
		"no length four days before":     {"2027-03-06 10:00", 0, "", visitDay, ""},
		"no length, said to be prenatal": {eveningBefore, 0, typePrenatal, visitDay, ""},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			if c.ended != "" {
				e.endPregnancy(c.ended)
			}
			id := e.visitFrom(c.start, c.minutes)
			if c.recorded != "" {
				e.setType(id, c.recorded)
			}
			if got := e.visitOptions()[0]; got.ReasonCode != c.want || got.Pickable != (c.want == "") {
				t.Fatalf("offered as %+v, want %q", got, c.want)
			}
			if c.want != "" {
				e.draftRefused(http.StatusConflict, id)
				return
			}
			e.wantCodes(e.draft(id), claim.CodeNoDuration)
		})
	}
}

func TestDraft_AVisitWithNoStartIsRefused(t *testing.T) {
	e := newEnv(t)
	id := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, created_at, duration_minutes) VALUES ($1, $2, '2027-03-10T15:00:00Z', 45) RETURNING id`, e.Engagement.ID, e.Staff.ID)

	if got := e.visitOptions()[0]; got.ReasonCode != claim.ReasonNoStart || got.Reason == nil || !strings.Contains(*got.Reason, "under Visits") {
		t.Fatalf("offered as %+v", got)
	}
	e.draftRefused(http.StatusConflict, id)
}

func TestDraft_APostpartumEngagementNeverBillsABirthUnlessSomeoneSaysSo(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	e.Exec(`UPDATE engagements SET kind = 'postpartum' WHERE id = $1`, e.Engagement.ID)
	id := e.visit(visitDay, 45)

	v := e.draft(id)
	if l := v.Lines[0]; l.ProcedureCode != codeVisit || l.DiagnosisCode != postpartumDiagnosis {
		t.Fatalf("line = %+v", l)
	}
	e.setType(id, typeBirth)
	e.wantCodes(e.read(v.ClaimID), claim.CodeVisitChanged)
}

func TestDraft_TwoVisitsThatReadAsTheBirthNeverBothBillIt(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	labor, later := e.visitFrom(eveningBefore, 360), e.visitFrom("2027-03-10 18:00", 45)
	v := e.draft(labor, later)
	e.attest(v, 0)
	e.attest(v, 1)

	e.wantCodes(e.read(v.ClaimID), claim.CodeBirthUnclear, claim.CodeBirthUnclear, claim.CodeLimitExceeded)
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	e.setType(later, typePostpartum)
	second := slices.IndexFunc(v.Lines, func(l claim.Line) bool { return l.VisitID == later })
	e.wantCodes(e.read(v.ClaimID), claim.CodeVisitChanged, claim.CodeLimitExceeded)
	e.refill(v, second, http.StatusOK)
	got := e.read(v.ClaimID)
	e.wantCodes(got)
	if got.Lines[second].ProcedureCode != codeVisit || got.Lines[second].DiagnosisCode != postpartumDiagnosis || got.Lines[1-second].ProcedureCode != codeBirth {
		t.Fatalf("lines = %+v", got.Lines)
	}
}

func TestDraft_ASecondDoulaCannotBillABirthAnotherClaimAlreadySent(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	second := e.Colleague(fixture.Doula())
	e.Exec(`UPDATE staff SET npi = $1 WHERE id = $2`, doulaNPI, second.ID)
	e.enrollDoula(second.ID, "medicaid-ny")
	theirs := e.visitBy(e.Engagement.ID, second.ID, visitDay, 300)
	sent := e.draft(e.visit(visitDay, 300))
	e.attest(sent, 0)
	e.send(sent.ClaimID, http.StatusOK, claim.SendRequest{})

	v := e.draft(theirs)
	e.Exec(`UPDATE claim_lines SET id = '00000000-0000-0000-0000-000000000001' WHERE version_id = $1`, v.VersionID)

	e.wantCodes(e.read(v.ClaimID), claim.CodeBirthAttestationNeeded, claim.CodeLimitExceeded)
}

func TestRefill_AVisitCorrectedAfterTheDraftFillsItsLineAgain(t *testing.T) {
	e := newEnv(t)
	id := e.visitFrom(eveningBefore, 360)
	v := e.draft(id)
	if v.Lines[0].ProcedureCode != codeVisit {
		t.Fatalf("line = %+v", v.Lines[0])
	}
	e.refill(v, 0, http.StatusOK)
	if e.activityCount("claim_line_changed") != 0 {
		t.Fatal("filling a line that agrees with its Visit is Activity")
	}

	e.endPregnancy(visitDay)
	stale := e.read(v.ClaimID)
	e.wantCodes(stale, claim.CodeVisitChanged)
	if want := "The Visit now bills as T1033, Z32.2, on Mar 10, 2027. Update this line from the Visit"; stale.Problems[0].Text != want {
		t.Fatalf("text = %q", stale.Problems[0].Text)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	e.refill(v, 0, http.StatusOK)
	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodeBirthAttestationNeeded)
	if l := got.Lines[0]; l.ProcedureCode != codeBirth || l.ServiceDate != visitDay || *l.ExpectedCents != 67500 || *l.ChargeCents != 90000 || l.PlaceOfService != "21" {
		t.Fatalf("line = %+v", l)
	}
	if e.activityCount("claim_line_changed") != 1 {
		t.Fatal("filling a line again is not in Activity")
	}

	e.attest(v, 0)
	e.setType(id, typePrenatal)
	e.refill(v, 0, http.StatusOK)
	if l := e.read(v.ClaimID).Lines[0]; l.ProcedureCode != codeVisit || l.AttestedAt != nil {
		t.Fatalf("line = %+v, want a visit with no birth attestation", l)
	}
}

func TestRefill_ReachesAClaimSentBefore(t *testing.T) {
	t.Run("a correction of a paid Claim", func(t *testing.T) {
		e := newEnv(t)
		paid := e.partlyPaid()
		e.refill(paid, 0, http.StatusConflict)
		e.endPregnancy(visitDay)
		draft := e.correct(paid.ClaimID)
		e.wantCodes(draft, claim.CodeVisitChanged)

		e.refill(draft, 0, http.StatusOK)

		if got := e.read(paid.ClaimID); got.Lines[0].ProcedureCode != codeBirth {
			t.Fatalf("line = %+v", got.Lines[0])
		}
	})
	t.Run("a Claim returned to fix", func(t *testing.T) {
		e := newEnv(t)
		v := e.sent()
		e.acknowledge(v.PatientControlNumber, rejected("Invalid date of service"))
		e.act(v.ClaimID, "refile", http.StatusOK)
		e.Exec(`UPDATE visits SET started_at = '2027-03-08T15:00:00Z' WHERE id = $1`, v.Lines[0].VisitID)
		again := e.read(v.ClaimID)
		e.wantCodes(again, claim.CodeVisitChanged)

		e.refill(again, 0, http.StatusOK)

		if got := e.read(v.ClaimID).Lines[0].ServiceDate; got != "2027-03-08" {
			t.Fatalf("date = %s", got)
		}
	})
}

func TestRefill_Refusals(t *testing.T) {
	t.Run("a Visit that no longer says enough", func(t *testing.T) {
		e := newEnv(t)
		e.endPregnancy(visitDay)
		id := e.visitFrom(eveningBefore, 360)
		v := e.draft(id)
		e.Exec(`UPDATE visits SET duration_minutes = NULL WHERE id = $1`, id)
		e.wantCodes(e.read(v.ClaimID), string(claim.ReasonNoLength), claim.CodeBirthAttestationNeeded)
	})
	t.Run("no Payer, another Payer, or one we cannot send to", func(t *testing.T) {
		e := newEnv(t)
		id := e.visit(visitDay, 45)
		v := e.draft(id)
		e.Exec(`UPDATE visits SET started_at = '2027-03-01T15:00:00Z' WHERE id = $1`, id)
		e.Exec(`UPDATE payer_periods SET effective_from = '2027-03-05' WHERE engagement_id = $1`, e.Engagement.ID)
		e.refill(v, 0, http.StatusConflict)
		e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, effective_from, effective_to) VALUES ($1, $2, 'tricare', '2027-01-01', '2027-03-04')`,
			e.Practice.ID, e.Engagement.ID)
		e.refill(v, 0, http.StatusConflict)
		e.Exec(`UPDATE payer_periods SET kind = 'medicaid_managed_care', jurisdiction = 'NY', plan = 'mmc-ny-fidelis' WHERE engagement_id = $1 AND kind = 'tricare'`, e.Engagement.ID)
		e.refill(v, 0, http.StatusConflict)
		if got := e.read(v.ClaimID).Lines[0].ServiceDate; got != visitDay {
			t.Fatalf("a refused fill changed the line to %s", got)
		}
	})
	t.Run("a stranger, no role, and a missing line", func(t *testing.T) {
		e := newEnv(t)
		v := e.draft(e.visit(visitDay, 45))
		e.refill(v, 0, http.StatusForbidden, e.As(e.Colleague()))
		missing := v
		missing.Lines = []claim.Line{{LineID: noSuchID}}
		e.refill(missing, 0, http.StatusNotFound)

		none := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
		none.refill(missing, 0, http.StatusForbidden)
	})
}

func TestStatus_ADenialOverTheDateOfTheBirthNamesTheDate(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	v := e.draft(e.visitFrom(eveningBefore, 360))
	e.attest(v, 0)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	if got := e.lastSubmission().Lines[0]; got.ServiceDate != visitDay || got.ProcedureCode != codeBirth {
		t.Fatalf("sent line = %+v", got)
	}

	e.acknowledge(v.PatientControlNumber, rejected("Invalid date of service"))

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotAccepted || !strings.Contains(st.Reason, "date of service") {
		t.Fatalf("status = %+v", st)
	}
}
