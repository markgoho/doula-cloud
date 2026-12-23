package superbill_test

import (
	"encoding/json/v2"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func TestStartingADraft_DraftsOneLineForEachVisitThatHappened(t *testing.T) {
	e := newEnv(t)
	e.endPregnancyOn(birthDay)
	prenatal := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	birth := e.visitAt(time.Date(2027, 3, 10, 18, 0, 0, 0, time.UTC))
	postpartum := e.visitAt(time.Date(2027, 3, 15, 15, 0, 0, 0, time.UTC))
	e.visitAt(time.Date(2027, 4, 1, 15, 0, 0, 0, time.UTC))
	e.undatedVisit()

	draft := e.startDraft()

	if draft.Status != superbill.StatusDraft || draft.Reference != nil {
		t.Fatalf("status %q reference %v, want a draft with no reference", draft.Status, draft.Reference)
	}
	want := []struct {
		visit, date, code, place, diagnosis string
		service                             superbill.ServiceType
	}{
		{prenatal, firstDay, procedureVisit, "12", diagnosisInstruction, superbill.Prenatal},
		{birth, birthDay, procedureBirth, "21", diagnosisInstruction, superbill.LaborAndBirth},
		{postpartum, "2027-03-15", procedureVisit, "12", diagnosisPostpartum, superbill.Postpartum},
	}
	if len(draft.Lines) != len(want) {
		t.Fatalf("got %d lines, want %d", len(draft.Lines), len(want))
	}
	for i, w := range want {
		l := draft.Lines[i]
		if *l.VisitID != w.visit || l.ServiceDate != w.date || l.ProcedureCode != w.code || l.PlaceOfService != w.place ||
			l.DiagnosisCode != w.diagnosis || l.ServiceType != w.service || l.ChargeCents != 0 || *l.StaffID != e.Staff.ID || l.StaffName == nil {
			t.Errorf("line %d = %+v, want %+v", i, l, w)
		}
	}
	if draft.Lines[1].Units != 1 || draft.Lines[0].Units != 0 {
		t.Errorf("units = %d and %d, want 0 for a T1032 with no minutes and 1 for T1033", draft.Lines[0].Units, draft.Lines[1].Units)
	}
}

func TestStartingADraft_OnAPostpartumEngagementEveryLineIsPostpartum(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.Kind("postpartum")))
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))

	draft := e.startDraft()

	if len(draft.Lines) != 1 || draft.Lines[0].ServiceType != superbill.Postpartum || draft.Lines[0].DiagnosisCode != diagnosisPostpartum {
		t.Fatalf("lines = %+v, want one postpartum line", draft.Lines)
	}
}

func TestStartingADraft_ALaborThatRanPastMidnightIsTheBirthOnTheDayOfTheBirth(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	labor := e.visitAt(time.Date(2027, 3, 10, 3, 0, 0, 0, time.UTC))
	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 360 WHERE id = $1`, labor)
	e.DB.ExecCorrectingOutcome(t, `UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = '2027-03-10' WHERE id = $1`, e.Engagement.ID)

	line := e.startDraft().Lines[0]

	if line.ServiceType != superbill.LaborAndBirth || line.ServiceDate != "2027-03-10" {
		t.Fatalf("line = %+v", line)
	}
}

func TestStartingADraft_RecordsWhoStartedItWithNoIdentity(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))

	e.startDraft()

	if n := e.activityCount("superbill_draft_started"); n != 1 {
		t.Fatalf("activity entries = %d, want 1", n)
	}
	var actorKind, actorStaff, diff string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT actor_kind::text, actor_staff_id::text, diff::text FROM activity WHERE action = 'superbill_draft_started'`,
	).Scan(&actorKind, &actorStaff, &diff); err != nil {
		t.Fatal(err)
	}
	var keys map[string]any
	if err := json.Unmarshal([]byte(diff), &keys); err != nil || len(keys) != 2 || keys["lineCount"] != float64(1) || keys["superbillId"] == nil {
		t.Fatalf("diff = %s, want only lineCount 1 and the Superbill id", diff)
	}
	if actorKind != staffActor || actorStaff != e.Staff.ID {
		t.Fatalf("actor = %s %s, want the Staff member who started it", actorKind, actorStaff)
	}
}

func TestADraft_OffersTheCodeListsTheDefaultsAndTheDoulasALineMayName(t *testing.T) {
	e := newEnv(t)
	doula := e.Colleague(fixture.Doula())
	admin := e.Colleague(fixture.Admin())
	visitor := e.Colleague(fixture.Contractor())
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`,
		e.Engagement.ID, visitor.ID, time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))

	got := e.startDraft().Options

	if d := got.Defaults; d.ServiceType != superbill.Prenatal || d.ProcedureCode != procedureVisit || d.PlaceOfService != "12" || d.DiagnosisCode != diagnosisInstruction {
		t.Fatalf("defaults = %+v, want the prenatal visit", d)
	}
	if len(got.ServiceTypes) != 3 || len(got.PlacesOfService) != 5 || len(got.DiagnosisCodes) != 4 || len(got.ProcedureCodes) != 5 {
		t.Fatalf("options = %+v, want 3 service types, 5 places, 4 diagnoses and 5 procedure codes", got)
	}
	named := map[string]bool{}
	for _, d := range got.Doulas {
		named[d.StaffID] = true
	}
	if !named[doula.ID] || !named[visitor.ID] || named[admin.ID] {
		t.Fatalf("doulas = %+v, want the Doula and the Visit's Staff member, not the Admin", got.Doulas)
	}
}

func TestDeletingADraft_RecordsWhoDeletedItAndReplacingLinesRecordsNothing(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	e.replace(draft.SuperbillID, goodLine())
	if n := e.activityCount("superbill_draft_deleted"); n != 0 {
		t.Fatalf("entries after replacing lines = %d, want 0", n)
	}

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+draft.SuperbillID, http.StatusNoContent, e.SignedIn)

	var actorKind, actorStaff string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT actor_kind::text, actor_staff_id::text FROM activity WHERE action = 'superbill_draft_deleted' AND subject_id = $1`, e.Engagement.ID,
	).Scan(&actorKind, &actorStaff); err != nil {
		t.Fatal(err)
	}
	if actorKind != staffActor || actorStaff != e.Staff.ID {
		t.Fatalf("actor = %s %s, want the Staff member who deleted it", actorKind, actorStaff)
	}
}

func TestStartingADraft_LeavesOutVisitsOnAnotherSuperbillUntilItIsDeleted(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	first := e.startDraft()

	second := e.startDraft()
	if len(second.Lines) != 0 {
		t.Fatalf("a second draft has %d lines, want 0: the Visit is on the first", len(second.Lines))
	}

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+first.SuperbillID, http.StatusNoContent, e.SignedIn)
	if again := e.startDraft(); len(again.Lines) != 1 {
		t.Fatalf("after deleting the first draft a new one has %d lines, want 1", len(again.Lines))
	}
}

func TestStartingADraft_ALineOnAVoidSuperbillFreesItsVisit(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	first := e.startDraft()
	e.Exec(`UPDATE superbills SET status = 'voided' WHERE id = $1`, first.SuperbillID)
	e.Exec(`UPDATE superbill_lines SET live = false WHERE superbill_id = $1`, first.SuperbillID)

	if again := e.startDraft(); len(again.Lines) != 1 {
		t.Fatalf("a draft after a void has %d lines, want 1", len(again.Lines))
	}
}

func TestOneVisitCannotBeOnTwoLiveSuperbillsInTheDatabase(t *testing.T) {
	e := newEnv(t)
	visit := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	e.startDraft()
	other := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, e.Engagement.ID)

	_, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO superbill_lines (practice_id, superbill_id, position, visit_id, service_date, service_type, procedure_code, units, place_of_service, diagnosis_code, charge_cents)
		 VALUES ($1, $2, 0, $3, '2027-03-01', 'prenatal', 'T1032', 1, '12', 'Z32.2', 0)`, e.Practice.ID, other, visit)
	if err == nil {
		t.Fatal("expected the partial unique index to refuse a second live line for one Visit")
	}
}

func TestReplacingLines_KeepsWhatWasSentAndWorksOutUnits(t *testing.T) {
	e := newEnv(t)
	visit := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	minutes, modifier := 70, "U1"
	staff := e.Staff.ID
	line := goodLine()
	line.VisitID, line.Minutes, line.Modifier, line.StaffID = &visit, &minutes, &modifier, &staff
	manual := goodLine()
	manual.ProcedureCode, manual.ServiceType, manual.ChargeCents = "99600", superbill.LaborAndBirth, 70000

	got := e.replace(draft.SuperbillID, line, manual)

	if len(got.Lines) != 2 {
		t.Fatalf("got %d lines, want 2", len(got.Lines))
	}
	if got.Lines[0].Units != 4 || *got.Lines[0].Modifier != "U1" || *got.Lines[0].Minutes != 70 || *got.Lines[0].VisitID != visit {
		t.Errorf("first line = %+v, want 70 minutes as 4 units, modifier U1 on the Visit", got.Lines[0])
	}
	if got.Lines[1].Units != 1 || got.Lines[1].VisitID != nil || got.Lines[1].StaffID != nil || got.Lines[1].StaffName != nil {
		t.Errorf("second line = %+v, want a line with no Visit and 1 unit", got.Lines[1])
	}
	if got.OnLinesCents != 75000 {
		t.Errorf("on lines = %d, want 75000", got.OnLinesCents)
	}
	if again := e.replace(draft.SuperbillID); len(again.Lines) != 0 {
		t.Errorf("replacing with no lines left %d", len(again.Lines))
	}
}

func TestReplacingLines_AnOverruledUnitCountStands(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	minutes, units := 70, 1
	line := goodLine()
	line.Minutes, line.Units = &minutes, &units

	if got := e.replace(draft.SuperbillID, line); got.Lines[0].Units != 1 {
		t.Fatalf("units = %d, want the overruled 1", got.Lines[0].Units)
	}
}

func TestReplacingLines_RefusesWhatBreaksARule(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	otherVisit := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-03-01') RETURNING id`,
		fixture.Engagement(t, e.DB, e.Practice).ID, e.Staff.ID)
	outsider := testdb.SeedStaff(t, e.DB, "outsider-uid")
	badUUID, outsiderID := "not-a-uuid", outsider
	longModifier, offList, shortCode := "ABC", "Z37.9", "T103"
	minus, huge := -1, 100000
	cases := []struct {
		name   string
		change func(*superbill.LineRequest)
		field  string
		status int
	}{
		{"a date in the future", func(l *superbill.LineRequest) { l.ServiceDate = "2027-03-21" }, "serviceDate", 400},
		{"a date that is not a date", func(l *superbill.LineRequest) { l.ServiceDate = "March 1" }, "serviceDate", 400},
		{"a service type off the list", func(l *superbill.LineRequest) { l.ServiceType = "other" }, "serviceType", 400},
		{"a procedure code of four characters", func(l *superbill.LineRequest) { l.ProcedureCode = shortCode }, "procedureCode", 400},
		{"a modifier of three characters", func(l *superbill.LineRequest) { l.Modifier = &longModifier }, "modifier", 400},
		{"a place of service off the list", func(l *superbill.LineRequest) { l.PlaceOfService = "99" }, "placeOfService", 400},
		{"a diagnosis code off the list", func(l *superbill.LineRequest) { l.DiagnosisCode = offList }, "diagnosisCode", 400},
		{"minutes below zero", func(l *superbill.LineRequest) { l.Minutes = &minus }, "minutes", 400},
		{"units far too large", func(l *superbill.LineRequest) { l.Units = &huge }, "units", 400},
		{"a charge below zero", func(l *superbill.LineRequest) { l.ChargeCents = -1 }, "chargeCents", 400},
		{"a Visit id that is not a uuid", func(l *superbill.LineRequest) { l.VisitID = &badUUID }, "visitId", 400},
		{"a doula id that is not a uuid", func(l *superbill.LineRequest) { l.StaffID = &badUUID }, "staffId", 400},
		{"a Visit of another Engagement", func(l *superbill.LineRequest) { l.VisitID = &otherVisit }, "visitId", 400},
		{"a doula who is not at this Practice", func(l *superbill.LineRequest) { l.StaffID = &outsiderID }, "staffId", 400},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			line := goodLine()
			tc.change(&line)
			body := reqtest.ExpectBody(t, http.MethodPut, e.linesURL(draft.SuperbillID), tc.status, e.SignedIn,
				reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{goodLine(), line}}))
			if !strings.Contains(string(body), `lines[1].`+tc.field) || !strings.Contains(string(body), string(apierr.CodeInvalidArgument)) {
				t.Fatalf("body %s does not name lines[1].%s as an invalid argument", body, tc.field)
			}
		})
	}
}

func TestReplacingLines_RefusesMoreThanTwoHundredLines(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	lines := make([]superbill.LineRequest, 201)
	for i := range lines {
		lines[i] = goodLine()
	}

	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: lines}))
}

func TestReplacingLines_ARefusalKeepsTheLinesAsTheyWere(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	e.replace(draft.SuperbillID, goodLine())
	bad := goodLine()
	bad.ServiceDate = "2027-03-21"

	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{bad}}))

	got := reqtest.Expect[superbill.DraftView](t, http.MethodGet, e.base()+"/"+draft.SuperbillID, http.StatusOK, e.SignedIn)
	if len(got.Lines) != 1 {
		t.Fatalf("lines = %d, want the 1 saved before the refusal", len(got.Lines))
	}
}

func TestReplacingLines_RefusesAVisitAlreadyOnAnotherSuperbill(t *testing.T) {
	e := newEnv(t)
	visit := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	e.startDraft()
	second := e.startDraft()
	line := goodLine()
	line.VisitID = &visit

	body := reqtest.ExpectBody(t, http.MethodPut, e.linesURL(second.SuperbillID), http.StatusConflict, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line}}))
	if !strings.Contains(string(body), superbill.MsgVisitOnAnotherSuperbill) {
		t.Fatalf("body %s, want it to name the other Superbill", body)
	}
}

func TestADepartedDoulaOnADraftLineStillResolves(t *testing.T) {
	e := newEnv(t)
	colleague := e.Colleague(fixture.Doula())
	visit := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3) RETURNING id`, e.Engagement.ID, colleague.ID, time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	testdb.RemoveMembership(t, e.DB, colleague.ID)
	staff := colleague.ID
	line := goodLine()
	line.VisitID, line.StaffID = &visit, &staff

	got := reqtest.Expect[superbill.DraftView](t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line}}))
	if got.Lines[0].StaffName == nil {
		t.Fatal("a departed doula's line has no name, want the departed-staff word")
	}
}

func TestADraftThatIsNotADraftCannotBeChangedOrDeleted(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	e.Exec(`UPDATE superbills SET status = 'issued' WHERE id = $1`, draft.SuperbillID)

	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusConflict, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{}))
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+draft.SuperbillID, http.StatusConflict, e.SignedIn)
}

func TestASuperbillOfAnotherEngagementIsNotFound(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement()
	foreign := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, other.ID)

	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+foreign, http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(foreign), http.StatusNotFound, e.SignedIn, reqtest.JSON(superbill.ReplaceLinesRequest{}))
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+foreign, http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/not-a-uuid", http.StatusBadRequest, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/not-a-uuid/lines", http.StatusBadRequest, e.SignedIn, reqtest.JSON(superbill.ReplaceLinesRequest{}))
	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(foreign), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("{")))
}

func TestListing_ShowsEachSuperbillWithItsStateAndTotal(t *testing.T) {
	e := newEnv(t)
	first := e.startDraft()
	e.replace(first.SuperbillID, goodLine(), goodLine())
	e.startDraft()

	got := reqtest.Expect[superbill.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)

	if len(got.Items) != 2 {
		t.Fatalf("items = %+v, want 2 and no more", got.Items)
	}
	var withLines superbill.Summary
	for _, s := range got.Items {
		if s.SuperbillID == first.SuperbillID {
			withLines = s
		}
	}
	if withLines.Status != superbill.StatusDraft || withLines.LineCount != 2 || withLines.TotalCents != 10000 {
		t.Fatalf("summary = %+v, want a draft of 2 lines totaling 10000", withLines)
	}
}

func TestEveryRouteIsOwnerAndAdminOnly(t *testing.T) {
	for _, tc := range []fixture.RoleCase{fixture.EmployeeDoulaCase, fixture.ContractorDoulaCase, fixture.NoRoleCase} {
		t.Run(tc.Name, func(t *testing.T) {
			e := newEnvAs(t, tc.Opts, fixture.Attached())
			id := testdb.Scalar[string](t, e.DB.Admin,
				`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, e.Engagement.ID)
			for _, r := range []struct{ method, url string }{
				{http.MethodGet, e.base()},
				{http.MethodGet, e.base() + "/" + id},
				{http.MethodPost, e.base()},
				{http.MethodPut, e.linesURL(id)},
				{http.MethodDelete, e.base() + "/" + id},
				{http.MethodGet, e.base() + "/" + id + "/check"},
				{http.MethodGet, e.pdfURL(id)},
				{http.MethodPost, e.issueURL(id)},
				{http.MethodPost, e.voidURL(id)},
			} {
				reqtest.ExpectStatus(t, r.method, r.url, http.StatusForbidden, e.SignedIn, reqtest.JSON(superbill.ReplaceLinesRequest{}), reqtest.Header("Idempotency-Key", issueKey))
			}
		})
	}
	t.Run("admin", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.Admin()})
		reqtest.ExpectStatus(t, http.MethodPost, e.base(), http.StatusCreated, e.SignedIn)
	})
}

func TestEngagementsItCannotReachAreRefused(t *testing.T) {
	e := newEnv(t)
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		t.Run(method, func(t *testing.T) {
			fixture.RefusesEngagementsItCannotReach(t, e.DB, method, func(id string) string {
				return e.PracticeURL("/engagements/" + id + "/superbills")
			}, e.SignedIn)
		})
	}
}

func TestAmountPaid_IsNetOfRefundsAndReversedPayments(t *testing.T) {
	e := newEnv(t)
	invoice := e.invoice()
	e.payment(invoice, "manual", 100000, nil)
	other := e.invoice()
	reversed := e.payment(other, "manual", 30000, nil)
	e.payment(other, "reversal", -30000, &reversed)
	third := e.invoice()
	refunded := e.payment(third, "stripe", 20000, nil)
	e.payment(third, "refund", -5000, &refunded)
	draft := e.startDraft()
	line := goodLine()
	line.ChargeCents = 40000

	got := e.replace(draft.SuperbillID, line)

	if got.AmountPaidCents != 115000 {
		t.Fatalf("amount paid = %d, want 115000 (100000 + 15000 refunded in part, the reversed 30000 counting for nothing)", got.AmountPaidCents)
	}
	if got.OnLinesCents != 40000 || got.LeftCents != 75000 {
		t.Fatalf("on lines %d left %d, want 40000 and 75000", got.OnLinesCents, got.LeftCents)
	}
}

// draftCharging is a draft with one one-unit line charging cents.
func (e *env) draftCharging(cents int64) superbill.DraftView {
	e.T.Helper()
	line := goodLine()
	line.ChargeCents = cents
	line.Units = new(int)
	*line.Units = 1
	return e.replace(e.startDraft().SuperbillID, line)
}

func TestAmountPaid_LeftTakesIssuedSuperbillsOffAndNeitherADraftNorAVoidOne(t *testing.T) {
	e := newEnv(t)
	e.payment(e.invoice(), "manual", 100000, nil)
	first := e.draftCharging(30000)
	second := e.startDraft()
	read := func() superbill.DraftView {
		return reqtest.Expect[superbill.DraftView](t, http.MethodGet, e.base()+"/"+second.SuperbillID, http.StatusOK, e.SignedIn)
	}

	if got := read(); got.OnOtherSuperbillCents != 0 || got.LeftCents != 100000 {
		t.Fatalf("other %d left %d, want 0 and 100000: a draft claims nothing", got.OnOtherSuperbillCents, got.LeftCents)
	}
	e.issue(first.SuperbillID)
	if got := read(); got.OnOtherSuperbillCents != 30000 || got.LeftCents != 70000 {
		t.Fatalf("other %d left %d, want 30000 and 70000", got.OnOtherSuperbillCents, got.LeftCents)
	}
	e.Exec(`UPDATE superbills SET status = 'voided' WHERE id = $1`, first.SuperbillID)
	if got := read(); got.OnOtherSuperbillCents != 0 {
		t.Fatalf("a void Superbill still counts: %d", got.OnOtherSuperbillCents)
	}
}

func TestIssuedChargesCents_SumsTheIssuedSuperbillsOfOneEngagement(t *testing.T) {
	e := newEnv(t)
	e.payment(e.invoice(), "manual", 100000, nil)
	first := e.draftCharging(30000)
	e.startDraft()
	read := func() int64 {
		tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback() }()
		cents, err := superbill.IssuedChargesCents(t.Context(), tx, e.Engagement.ID)
		if err != nil {
			t.Fatal(err)
		}
		return cents
	}

	if got := read(); got != 0 {
		t.Fatalf("issued charges = %d, want 0 with only drafts", got)
	}
	e.issue(first.SuperbillID)
	if got := read(); got != 30000 {
		t.Fatalf("issued charges = %d, want 30000", got)
	}
}

func TestAmountPaid_IsZeroWithNoPayments(t *testing.T) {
	e := newEnv(t)
	if got := e.startDraft(); got.AmountPaidCents != 0 || got.LeftCents != 0 {
		t.Fatalf("paid %d left %d, want 0 and 0", got.AmountPaidCents, got.LeftCents)
	}
}

func TestADraftReadsTheDoulasNPIAndCertificationLive(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	if l := draft.Lines[0]; l.StaffNPI != nil || l.StaffCertification != nil {
		t.Fatalf("a doula with none on file shows %v and %v", l.StaffNPI, l.StaffCertification)
	}

	e.Exec(`UPDATE staff SET npi = '1234567893', certification = 'CD(DONA), DONA International' WHERE id = $1`, e.Staff.ID)

	got := reqtest.Expect[superbill.DraftView](t, http.MethodGet, e.base()+"/"+draft.SuperbillID, http.StatusOK, e.SignedIn)
	if l := got.Lines[0]; l.StaffNPI == nil || *l.StaffNPI != "1234567893" || l.StaffCertification == nil || *l.StaffCertification != "CD(DONA), DONA International" {
		t.Fatalf("line doula details = %v and %v, want the NPI and certification just entered", l.StaffNPI, l.StaffCertification)
	}
}

func TestReplacingLines_RefusesAVisitAlreadyOnAClaim(t *testing.T) {
	e := newEnv(t)
	visit := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	e.Exec(`INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id)
		VALUES ($1, $2, 'claim', gen_random_uuid(), gen_random_uuid())`, e.Practice.ID, visit)
	draft := e.startDraft()
	line := goodLine()
	line.VisitID = &visit

	body := reqtest.ExpectBody(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusConflict, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line}}))
	if !strings.Contains(string(body), superbill.MsgVisitOnAClaim) {
		t.Fatalf("body %s, want it to name the Claim", body)
	}
}

func TestReplacingLines_At2amRefusesAVisitThatIsNotOver(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	draft := e.startDraft()
	goingOn := e.visitUntil(twoAM.Add(-4*time.Hour), twoAM.Add(4*time.Hour))
	toCome := e.visitAt(twoAM.Add(time.Hour))
	undated := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2) RETURNING id`, e.Engagement.ID, e.Staff.ID)
	onVisit := func(id string) superbill.LineRequest {
		line := goodLine()
		line.VisitID = &id
		return line
	}

	for name, id := range map[string]string{"going on": goingOn, "to come": toCome, "with no start": undated} {
		t.Run(name, func(t *testing.T) {
			body := reqtest.ExpectBody(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusConflict, e.SignedIn,
				reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{goodLine(), onVisit(id)}}))
			wantNotOver(t, body, "lines[1].visitId")
		})
	}

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, goingOn)
	if got := e.replace(draft.SuperbillID, goodLine(), onVisit(goingOn)); len(got.Lines) != 2 {
		t.Fatalf("lines = %d, want both saved once the Visit's length is recorded", len(got.Lines))
	}
}

func TestStartingADraft_At2amLeavesOutTheVisitStillGoingOn(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	tenPM, sixAM := twoAM.Add(-4*time.Hour), twoAM.Add(4*time.Hour)
	goingOn := e.visitAt(tenPM)
	noEnd := e.visitAt(tenPM.Add(time.Minute))
	recorded := e.visitAt(tenPM.Add(2 * time.Minute))
	leftEarly := e.visitAt(twoAM.Add(time.Hour))
	e.Exec(`UPDATE visits SET scheduled_end_at = $1 WHERE id IN ($2, $3, $4)`, sixAM, goingOn, recorded, leftEarly)
	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, recorded)
	e.Exec(`UPDATE visits SET started_at = $2, duration_minutes = 60 WHERE id = $1`, leftEarly, twoAM.Add(-2*time.Hour))

	got := []string{}
	for _, l := range e.startDraft().Lines {
		got = append(got, *l.VisitID)
	}

	if want := []string{noEnd, recorded, leftEarly}; !slices.Equal(got, want) {
		t.Fatalf("offered %v, want %v and not %s, which ends at 6am", got, want, goingOn)
	}
}

func (e *env) read(id string) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodGet, e.base()+"/"+id, http.StatusOK, e.SignedIn)
}

func visitsOffered(d superbill.DraftView) []string {
	ids := []string{}
	for _, l := range d.VisitLines {
		ids = append(ids, l.VisitID)
	}
	return ids
}

func TestADraft_OffersARemovedVisitAsTheLineANewDraftGivesIt(t *testing.T) {
	e := newEnv(t)
	e.endPregnancyOn(birthDay)
	prenatal := e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	birth := e.visitAt(time.Date(2027, 3, 10, 18, 0, 0, 0, time.UTC))
	draft := e.startDraft()

	if got, want := visitsOffered(e.read(draft.SuperbillID)), []string{prenatal, birth}; !slices.Equal(got, want) {
		t.Fatalf("Visits with both on lines = %v, want %v", got, want)
	}

	removed := e.replace(draft.SuperbillID, goodLine())
	if got, want := visitsOffered(removed), []string{prenatal, birth}; !slices.Equal(got, want) {
		t.Fatalf("Visits after both lines are removed = %v, want %v", got, want)
	}
	for i, l := range removed.VisitLines {
		drafted := draft.Lines[i]
		again := superbill.Line{
			LineID: drafted.LineID, VisitID: &l.VisitID, ServiceDate: l.ServiceDate, ServiceType: l.ServiceType, ProcedureCode: l.ProcedureCode,
			Units: l.Units, PlaceOfService: l.PlaceOfService, DiagnosisCode: l.DiagnosisCode, ChargeCents: l.ChargeCents,
			StaffID: &l.StaffID, StaffName: &l.StaffName,
		}
		if !reflect.DeepEqual(again, drafted) {
			t.Errorf("line offered for Visit %d = %+v, want the one the draft started with, %+v", i, again, drafted)
		}
	}
}

func TestADraft_OffersOnlyVisitsANewDraftWould(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	over := e.visitAt(twoAM.Add(-48 * time.Hour))
	onAnother := e.visitAt(twoAM.Add(-47 * time.Hour))
	onClaim := e.visitAt(twoAM.Add(-46 * time.Hour))
	other := e.startDraft()
	line := goodLine()
	line.VisitID = &onAnother
	e.replace(other.SuperbillID, line)
	e.Exec(`INSERT INTO visit_billing_claims (practice_id, visit_id, kind, record_id, line_id)
		VALUES ($1, $2, 'claim', gen_random_uuid(), gen_random_uuid())`, e.Practice.ID, onClaim)
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`, e.AnotherEngagement().ID, e.Staff.ID, twoAM.Add(-48*time.Hour))
	draft := e.startDraft()
	goingOn := e.visitUntil(twoAM.Add(-4*time.Hour), twoAM.Add(4*time.Hour))
	e.visitAt(twoAM.Add(time.Hour))
	e.undatedVisit()

	if got, want := visitsOffered(e.read(draft.SuperbillID)), []string{over}; !slices.Equal(got, want) {
		t.Fatalf("offered %v, want only %v", got, want)
	}

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, goingOn)
	if got, want := visitsOffered(e.read(draft.SuperbillID)), []string{over, goingOn}; !slices.Equal(got, want) {
		t.Fatalf("offered %v, want the Visit that ended after the draft was started too, %v", got, want)
	}
}

func TestASuperbillThatIsNotADraftOffersNoVisit(t *testing.T) {
	e := newEnv(t)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	e.Exec(`UPDATE superbills SET status = 'issued' WHERE id = $1`, draft.SuperbillID)

	if got := visitsOffered(e.read(draft.SuperbillID)); len(got) != 0 {
		t.Fatalf("offered %v, want none", got)
	}
}

func TestADraft_NamesADepartedDoulaOnTheVisitItOffers(t *testing.T) {
	e := newEnv(t)
	colleague := e.Colleague(fixture.Doula())
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`,
		e.Engagement.ID, colleague.ID, time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	testdb.RemoveMembership(t, e.DB, colleague.ID)

	if got := e.read(draft.SuperbillID).VisitLines; len(got) != 1 || got[0].StaffName != activity.DepartedStaffName {
		t.Fatalf("Visits = %+v, want one that names %q", got, activity.DepartedStaffName)
	}
}
