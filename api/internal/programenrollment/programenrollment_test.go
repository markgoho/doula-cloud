package programenrollment_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	startDate     = "2027-01-02"
	statusActive  = "active"
	statusApplied = "applied"
	groupNPI      = "1234567893"
	otherGroupNPI = "1245319599"
	doulaNPI      = "1999999984"
	doulaName     = "Priya Raman"
	program       = "medicaid-ny"
	plan          = "mmc-ny-fidelis"
)

var now = time.Date(2027, time.March, 10, 15, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
	doula fixture.StaffRecord
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s := fixture.NewScene(t, fixture.Routes(programenrollment.Mount), fixture.At(now),
		fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Chen")))
	s.Exec(`UPDATE practices SET billing_npi = $1 WHERE id = $2`, groupNPI, s.Practice.ID)
	e := &env{Scene: s, doula: s.Colleague(fixture.Doula(), fixture.StaffName(doulaName))}
	e.npi(e.doula.ID, doulaNPI)
	testdb.SignStatements(t, s.DB, s.Practice.ID, "", startDate)
	return e
}

func (e *env) npi(staffID, number string) {
	e.T.Helper()
	e.Exec(`UPDATE staff SET npi = NULLIF($1, '') WHERE id = $2`, number, staffID)
}

func (e *env) billingNPI(number string) {
	e.T.Helper()
	e.Exec(`UPDATE practices SET billing_npi = NULLIF($1, '') WHERE id = $2`, number, e.Practice.ID)
}

func (e *env) reasons(payerID, on string) []string {
	e.T.Helper()
	out := []string{}
	for _, reason := range e.ready(payerID, on).Reasons {
		out = append(out, reason.Code)
	}
	return out
}

func activeWithNoGroup() programenrollment.PutRequest {
	req := activeNY()
	req.GroupNPI = ""
	return req
}

func (e *env) enrollmentURL(staffID, payerID string) string {
	return e.PracticeURL("/staff/" + staffID + "/program-enrollments/" + payerID)
}

func (e *env) recordURL(staffID string) string {
	return e.PracticeURL("/staff/" + staffID + "/program-enrollments")
}

func (e *env) certURL(staffID string) string {
	return e.PracticeURL("/staff/" + staffID + "/certification-statement")
}

func activeNY() programenrollment.PutRequest {
	return programenrollment.PutRequest{
		ProviderID: "NY-12345", Status: programenrollment.StatusActive,
		EffectiveFrom: startDate, RevalidationDue: "2031-12-31", GroupNPI: groupNPI,
	}
}

func (e *env) put(who reqtest.Option, staffID, payerID string, req programenrollment.PutRequest) programenrollment.Record {
	e.T.Helper()
	return reqtest.Expect[programenrollment.Record](e.T, http.MethodPut, e.enrollmentURL(staffID, payerID), http.StatusOK, who, reqtest.JSON(req))
}

func (e *env) sign(who reqtest.Option, staffID, signedOn string) programenrollment.Record {
	e.T.Helper()
	return reqtest.Expect[programenrollment.Record](e.T, http.MethodPut, e.certURL(staffID), http.StatusOK, who,
		reqtest.JSON(programenrollment.CertificationRequest{SignedOn: signedOn}))
}

func (e *env) unsign(who reqtest.Option, staffID, signedOn string) programenrollment.Record {
	e.T.Helper()
	return reqtest.Expect[programenrollment.Record](e.T, http.MethodDelete, e.certURL(staffID)+"/"+signedOn, http.StatusOK, who)
}

func (e *env) acts(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE practice_id = $1 AND subject_kind = 'membership' AND action = $2`, e.Practice.ID, action)
}

func (e *env) ready(payerID, on string) programenrollment.Readiness {
	e.T.Helper()
	return e.readySent(payerID, on, "2027-03-10")
}

func (e *env) readySent(payerID, on, sentOn string) programenrollment.Readiness {
	e.T.Helper()
	tx := e.DB.BeginAdmin(e.T)
	got, err := programenrollment.Ready(e.T.Context(), tx, e.Practice.ID, e.doula.ID, "", payerID, on, sentOn)
	if err != nil {
		e.T.Fatalf("Ready: %v", err)
	}
	return got
}

func TestDoulaRecordsHerOwnEnrollment_WithWhoAndWhen(t *testing.T) {
	e := newEnv(t)

	rec := e.put(e.As(e.doula), e.doula.ID, program, activeNY())

	if len(rec.Enrollments) != 1 || rec.Enrollments[0].Status != statusActive || rec.Enrollments[0].PayerName == "" {
		t.Fatalf("enrollments = %+v, want one active with the program's name", rec.Enrollments)
	}
	if got := e.acts("program_enrollment_recorded"); got != 1 {
		t.Fatalf("activity rows = %d, want 1", got)
	}
	actor := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT actor_staff_id::text FROM activity WHERE practice_id = $1 AND action = 'program_enrollment_recorded'`, e.Practice.ID)
	if actor != e.doula.ID {
		t.Fatalf("actor = %q, want the doula %q", actor, e.doula.ID)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT (diff->>'payerId') || ' ' || (diff->>'status') || ' ' || (diff->'changed')::text FROM activity WHERE practice_id = $1 AND action = 'program_enrollment_recorded'`, e.Practice.ID)
	if want := `medicaid-ny active ["status"]`; diff != want {
		t.Fatalf("diff = %s, want %s", diff, want)
	}
}

func TestOwnerRecordsAnotherDoulasEnrollment(t *testing.T) {
	e := newEnv(t)

	e.put(e.SignedIn, e.doula.ID, program, activeNY())

	actor := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT actor_staff_id::text FROM activity WHERE practice_id = $1 AND action = 'program_enrollment_recorded'`, e.Practice.ID)
	if actor != e.Staff.ID {
		t.Fatalf("actor = %q, want the Owner %q", actor, e.Staff.ID)
	}
}

func TestAdminRecordsAnotherDoulasEnrollment(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())

	e.put(e.As(admin), e.doula.ID, program, activeNY())
}

func TestAnotherDoulaIsRefused_ReadingAndWriting(t *testing.T) {
	e := newEnv(t)
	other := e.Colleague(fixture.Doula())

	expectForbidden(t, http.MethodPut, e.enrollmentURL(e.doula.ID, program),
		e.As(other), reqtest.JSON(activeNY()))
	expectForbidden(t, http.MethodPut, e.certURL(e.doula.ID),
		e.As(other), reqtest.JSON(programenrollment.CertificationRequest{SignedOn: startDate}))
	expectForbidden(t, http.MethodGet, e.recordURL(e.doula.ID), e.As(other))
	if got := e.acts("program_enrollment_recorded"); got != 0 {
		t.Fatalf("activity rows = %d, want none", got)
	}
}

func TestSavingTheSameEnrollmentAgainRecordsNothing(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())

	e.put(e.As(e.doula), e.doula.ID, program, activeNY())

	if got := e.acts("program_enrollment_recorded"); got != 1 {
		t.Fatalf("activity rows = %d, want 1", got)
	}
}

func TestChangingAnEnrollmentNamesTheFieldsThatMoved(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	req := activeNY()
	req.Status = programenrollment.StatusEnded
	req.RevalidationDue = "2032-01-01"

	rec := e.put(e.As(e.doula), e.doula.ID, program, req)

	if rec.Enrollments[0].Status != "ended" {
		t.Fatalf("status = %q, want ended", rec.Enrollments[0].Status)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT (diff->'changed')::text FROM activity WHERE practice_id = $1 AND action = 'program_enrollment_recorded' AND diff->>'status' = 'ended'`, e.Practice.ID)
	if want := `["status", "revalidationDue"]`; diff != want {
		t.Fatalf("diff = %s, want %s", diff, want)
	}
}

func TestAnAppliedEnrollmentNeedsNoIDOrDate(t *testing.T) {
	e := newEnv(t)

	rec := e.put(e.As(e.doula), e.doula.ID, plan, programenrollment.PutRequest{Status: programenrollment.StatusApplied})

	if rec.Enrollments[0].PayerID != plan || rec.Enrollments[0].PayerName == "" {
		t.Fatalf("enrollments = %+v, want the plan, named", rec.Enrollments)
	}
}

func TestRefusals_NameTheFieldAndSaveNothing(t *testing.T) {
	long := make([]byte, 41)
	for i := range long {
		long[i] = 'a'
	}
	cases := []struct {
		name  string
		req   programenrollment.PutRequest
		field string
	}{
		{"unknown status", programenrollment.PutRequest{Status: "pending"}, "status"},
		{"active without an ID", programenrollment.PutRequest{Status: statusActive, EffectiveFrom: startDate, GroupNPI: groupNPI}, "providerId"},
		{"an ID too long", programenrollment.PutRequest{Status: statusApplied, ProviderID: string(long)}, "providerId"},
		{"active without a start", programenrollment.PutRequest{Status: statusActive, ProviderID: "1", GroupNPI: groupNPI}, "effectiveFrom"},
		{"a start that is not a date", programenrollment.PutRequest{Status: statusApplied, EffectiveFrom: "soon"}, "effectiveFrom"},
		{"a revalidation that is not a date", programenrollment.PutRequest{Status: statusApplied, RevalidationDue: "later"}, "revalidationDue"},
		{"a revalidation before the start", programenrollment.PutRequest{Status: statusApplied, EffectiveFrom: "2027-02-01", RevalidationDue: "2027-01-01"}, "revalidationDue"},
		{"active without a group", programenrollment.PutRequest{Status: statusActive, ProviderID: "1", EffectiveFrom: startDate}, "groupNpi"},
		{"a group NPI that fails the check", programenrollment.PutRequest{Status: statusApplied, GroupNPI: "1234567890"}, "groupNpi"},
	}
	e := newEnv(t)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			expectField(t, http.MethodPut, e.enrollmentURL(e.doula.ID, program), http.StatusBadRequest, apierr.CodeInvalidArgument, tc.field,
				e.As(e.doula), reqtest.JSON(tc.req))
		})
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM program_enrollments`); got != 0 {
		t.Fatalf("rows = %d, want none", got)
	}
}

func TestOnlyAProgramOrPlanFromTheRatesFileCanBeEnrolled(t *testing.T) {
	e := newEnv(t)

	for _, id := range []string{"superbill-default", "no-such-payer"} {
		reqtest.ExpectStatus(t, http.MethodPut, e.enrollmentURL(e.doula.ID, id), http.StatusBadRequest,
			e.As(e.doula), reqtest.JSON(programenrollment.PutRequest{Status: statusApplied}))
	}
}

func TestSomeoneWithNoMembershipHereIsNotFound(t *testing.T) {
	e := newEnv(t)
	stranger := "00000000-0000-0000-0000-000000000001"

	reqtest.ExpectStatus(t, http.MethodGet, e.recordURL(stranger), http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.enrollmentURL(stranger, program), http.StatusNotFound, e.SignedIn,
		reqtest.JSON(programenrollment.PutRequest{Status: statusApplied}))
	reqtest.ExpectStatus(t, http.MethodPut, e.certURL(stranger), http.StatusNotFound, e.SignedIn,
		reqtest.JSON(programenrollment.CertificationRequest{SignedOn: startDate}))
}

func TestARecordLists_ThePrograms_TheEnrollments_AndTheCertification(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")

	rec := reqtest.Expect[programenrollment.Record](t, http.MethodGet, e.recordURL(e.doula.ID), http.StatusOK, e.As(e.doula))

	if rec.Name != doulaName || len(rec.Enrollments) != 1 || !rec.CertificationRequired {
		t.Fatalf("record = %+v, want her name, one enrollment, the certification required", rec)
	}
	if rec.Certification.SignedOn != "2027-01-15" || rec.Certification.DueOn != "2028-01-15" {
		t.Fatalf("certification = %+v, want signed 2027-01-15, due one year on", rec.Certification)
	}
	ids := map[string]bool{}
	for _, p := range rec.Programs {
		ids[p.PayerID] = true
	}
	if !ids[program] || !ids[plan] || ids["superbill-default"] {
		t.Fatalf("programs = %v, want New York's program and plans and no commercial payer", ids)
	}
}

func TestCertification_RecordedClearedAndRefused(t *testing.T) {
	e := newEnv(t)

	rec := e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")
	if rec.Certification.DueOn != "2028-01-15" {
		t.Fatalf("certification = %+v", rec.Certification)
	}
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")
	if got := e.acts("certification_statement_recorded"); got != 1 {
		t.Fatalf("activity rows after saving the same date = %d, want 1", got)
	}
	cleared := e.unsign(e.As(e.doula), e.doula.ID, "2027-01-15")
	e.unsign(e.As(e.doula), e.doula.ID, "2027-01-15")
	if cleared.Certification.SignedOn != "" || cleared.Certification.DueOn != "" {
		t.Fatalf("certification = %+v, want cleared", cleared.Certification)
	}
	if got := e.acts("certification_statement_removed"); got != 1 {
		t.Fatalf("activity rows for the removal = %d, want 1", got)
	}
	for _, bad := range []string{"", "yesterday", "2027-03-11"} {
		expectField(t, http.MethodPut, e.certURL(e.doula.ID), http.StatusBadRequest, apierr.CodeInvalidArgument, "signedOn",
			e.As(e.doula), reqtest.JSON(programenrollment.CertificationRequest{SignedOn: bad}))
	}
}

func TestReady_NeedsAnActiveEnrollmentTheGroupAndACurrentStatement(t *testing.T) {
	e := newEnv(t)
	on := "2027-03-10"
	codes := func(r programenrollment.Readiness) []string {
		var out []string
		for _, reason := range r.Reasons {
			out = append(out, reason.Code)
		}
		return out
	}

	if got := e.ready(program, on); got.Ready || len(got.Reasons) != 3 || got.Reasons[0].Code != programenrollment.ReasonNotEnrolled {
		t.Fatalf("nothing recorded = %+v, want not enrolled, no group, no statement", got)
	}
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	if got := codes(e.ready(program, on)); len(got) != 1 || got[0] != programenrollment.ReasonNoCertification {
		t.Fatalf("enrolled, no statement = %v", got)
	}
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2027-01-16")
	if got := e.ready(program, on); !got.Ready || len(got.Reasons) != 0 {
		t.Fatalf("everything in place = %+v, want ready", got)
	}
	if got := codes(e.readySent(program, on, "2028-01-16")); len(got) != 1 || got[0] != programenrollment.ReasonCertificationExpired {
		t.Fatalf("sent a year and a day after signing = %v, want the statement expired", got)
	}
	if got := e.readySent(program, on, "2028-01-15"); !got.Ready {
		t.Fatalf("sent on the renewal date = %+v, want ready", got)
	}
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", startDate)
	if got := codes(e.readySent(program, "2027-01-14", on)); len(got) != 1 || got[0] != programenrollment.ReasonCertificationGap {
		t.Fatalf("care the day before it was signed = %v, want no statement to cover it", got)
	}
	e.sign(e.As(e.doula), e.doula.ID, "2026-12-01")
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2026-12-01")
	if got := codes(e.ready(program, "2027-01-01")); len(got) != 1 || got[0] != programenrollment.ReasonNotStarted {
		t.Fatalf("before the effective date = %v", got)
	}
	e.Exec(`UPDATE practices SET billing_npi = $1 WHERE id = $2`, otherGroupNPI, e.Practice.ID)
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", startDate)
	if got := codes(e.ready(program, on)); len(got) != 1 || got[0] != programenrollment.ReasonNoGroup {
		t.Fatalf("a different group = %v, want no group affiliation", got)
	}
}

func TestAnIndividualsOwnNPIAsTheBillingNPINeedsNoGroup(t *testing.T) {
	for _, payerID := range []string{program, plan} {
		t.Run(payerID, func(t *testing.T) {
			e := newEnv(t)
			e.billingNPI(doulaNPI)

			rec := e.put(e.As(e.doula), e.doula.ID, payerID, activeWithNoGroup())
			e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")

			if want := (programenrollment.Biller{BillsAs: programenrollment.BillsAsIndividual, NPI: doulaNPI, Name: doulaName}); rec.Biller != want || rec.NPI != doulaNPI {
				t.Fatalf("biller = %+v, npi %q, want %+v", rec.Biller, rec.NPI, want)
			}
			if !rec.CertificationRequired {
				t.Fatal("an individual signs the Certification Statement too")
			}
			if got := e.ready(payerID, "2027-03-10"); !got.Ready {
				t.Fatalf("readiness = %+v, want ready with no group", got)
			}
		})
	}
}

func TestAnIndividualsNPIDoesNotBillForAnotherDoula(t *testing.T) {
	e := newEnv(t)
	owner := "1234567893"
	e.npi(e.Staff.ID, owner)
	e.billingNPI(owner)
	rec := e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	if want := (programenrollment.Biller{BillsAs: programenrollment.BillsAsIndividual, NPI: owner, Name: "Maya Chen"}); rec.Biller != want {
		t.Fatalf("biller = %+v in the doula's own session, want %+v", rec.Biller, want)
	}
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")

	got := e.ready(program, "2027-03-10")

	if len(got.Reasons) != 1 || got.Reasons[0].Code != programenrollment.ReasonBillsAsAnother {
		t.Fatalf("readiness = %+v, want held back by the Owner's own NPI, even with a group recorded", got)
	}
	if want := "The billing NPI is Maya Chen's own. To bill for this doula, enter a group's NPI in Billing details"; got.Reasons[0].Text != want {
		t.Fatalf("text = %q, want %q", got.Reasons[0].Text, want)
	}
}

func TestADoulaAloneWithAGroupsNPIIsStillLinkedToIt(t *testing.T) {
	s := fixture.NewScene(t, fixture.Routes(programenrollment.Mount), fixture.At(now), fixture.SignedInAs(fixture.Founder()))
	e := &env{Scene: s, doula: s.Staff}
	e.npi(s.Staff.ID, doulaNPI)
	e.billingNPI(groupNPI)

	expectField(t, http.MethodPut, e.enrollmentURL(s.Staff.ID, program), http.StatusBadRequest, apierr.CodeInvalidArgument, "groupNpi",
		s.SignedIn, reqtest.JSON(activeWithNoGroup()))
	rec := e.put(s.SignedIn, s.Staff.ID, program, activeNY())
	e.sign(s.SignedIn, s.Staff.ID, "2027-01-15")
	testdb.SignStatements(t, s.DB, s.Practice.ID, "", startDate)

	if rec.Biller.BillsAs != programenrollment.BillsAsGroup || rec.Biller.Name != "" {
		t.Fatalf("biller = %+v, want a group, whatever the number of Staff", rec.Biller)
	}
	if got := e.ready(program, "2027-03-10"); !got.Ready {
		t.Fatalf("readiness = %+v, want ready", got)
	}
}

func TestBeforeBothNPIsAreOnFileTheMissingOneIsNamedAndNoGroupIsAskedFor(t *testing.T) {
	cases := map[string]struct{ billing, doula, want string }{
		"no NPI for the doula": {groupNPI, "", programenrollment.ReasonNoDoulaNPI},
		"no billing NPI":       {"", doulaNPI, programenrollment.ReasonNoBillingNPI},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.billingNPI(tc.billing)
			e.npi(e.doula.ID, tc.doula)

			rec := e.put(e.As(e.doula), e.doula.ID, program, activeWithNoGroup())
			e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")

			if rec.Biller.BillsAs != programenrollment.BillsAsUnknown {
				t.Fatalf("biller = %+v, want unknown", rec.Biller)
			}
			if got := e.reasons(program, "2027-03-10"); len(got) != 1 || got[0] != tc.want {
				t.Fatalf("reasons = %v, want %s", got, tc.want)
			}
		})
	}
}

func TestReady_ANewYorkPlanFollowsTheProgramsRulesAndAsksForNoStatement(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, plan, activeNY())

	if got := e.ready(plan, "2027-03-10"); !got.Ready {
		t.Fatalf("plan = %+v, want ready with no Certification Statement", got)
	}
	if got := e.ready(program, "2027-03-10"); got.Ready {
		t.Fatalf("program = %+v, want not ready: only the plan is enrolled", got)
	}
}

func TestReady_EndedAppliedAndLapsedRevalidationAreNotReady(t *testing.T) {
	e := newEnv(t)
	cases := map[string]programenrollment.PutRequest{
		programenrollment.ReasonEnded:               {ProviderID: "1", Status: "ended", EffectiveFrom: startDate},
		programenrollment.ReasonApplied:             {Status: statusApplied},
		programenrollment.ReasonRevalidationOverdue: {ProviderID: "1", Status: statusActive, EffectiveFrom: "2020-01-02", RevalidationDue: "2027-03-09"},
	}
	for code, req := range cases {
		req.GroupNPI = groupNPI
		e.put(e.As(e.doula), e.doula.ID, program, req)
		got := e.ready(program, "2027-03-10")
		if got.Ready || got.Reasons[0].Code != code || got.Reasons[0].Text == "" {
			t.Fatalf("%s: = %+v", code, got)
		}
	}
}

func TestReady_RefusesAPayerThatIsNotAProgram(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAdmin(t)

	if _, err := programenrollment.Ready(t.Context(), tx, e.Practice.ID, e.doula.ID, "", "superbill-default", "2027-03-10", "2027-03-10"); err == nil {
		t.Fatal("Ready for a commercial payer = nil error, want ErrUnknownProgram")
	}
}

func TestGrid_ListsEveryDoulaAgainstEveryProgram_AndSaysWhy(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	e.put(e.As(e.doula), e.doula.ID, plan, programenrollment.PutRequest{Status: statusApplied})

	grid := reqtest.Expect[programenrollment.Grid](t, http.MethodGet, e.PracticeURL("/billing-setup/program-enrollments"), http.StatusOK, e.SignedIn)

	if grid.Today != "2027-03-10" {
		t.Fatalf("today = %q, want the Practice's day", grid.Today)
	}
	if want := (programenrollment.Biller{BillsAs: programenrollment.BillsAsGroup, NPI: groupNPI}); grid.Biller != want {
		t.Fatalf("biller = %+v, want %+v", grid.Biller, want)
	}
	if len(grid.Columns) != 2 || grid.Columns[0].PayerID != program || grid.Columns[1].PayerID != plan {
		t.Fatalf("columns = %+v, want the program and the one plan somebody is enrolled with", grid.Columns)
	}
	if len(grid.Rows) != 1 || grid.Rows[0].Name != doulaName {
		t.Fatalf("rows = %+v, want the one doula (the Owner holds no Doula role here)", grid.Rows)
	}
	cells := grid.Rows[0].Cells
	if cells[0].Ready || cells[0].Status != statusActive || cells[0].Reasons[0].Code != programenrollment.ReasonNoCertification {
		t.Fatalf("program cell = %+v, want active and held back by the statement", cells[0])
	}
	if cells[1].Status != statusApplied || cells[1].Reasons[0].Code != programenrollment.ReasonApplied {
		t.Fatalf("plan cell = %+v, want applied", cells[1])
	}
}

func TestGrid_ASoloDoulaSeesOneRowOfHerOwn(t *testing.T) {
	s := fixture.NewScene(t, fixture.Routes(programenrollment.Mount), fixture.At(now), fixture.SignedInAs(fixture.Founder()))

	grid := reqtest.Expect[programenrollment.Grid](t, http.MethodGet, s.PracticeURL("/billing-setup/program-enrollments"), http.StatusOK, s.SignedIn)

	if len(grid.Rows) != 1 || grid.Rows[0].Cells[0].Status != "none" || grid.Rows[0].Cells[0].Reasons[0].Code != programenrollment.ReasonNotEnrolled {
		t.Fatalf("rows = %+v, want her one row, not enrolled", grid.Rows)
	}
}

func TestGrid_IsForOwnersAndAdminsOnly(t *testing.T) {
	e := newEnv(t)

	expectForbidden(t, http.MethodGet, e.PracticeURL("/billing-setup/program-enrollments"), e.As(e.doula))
}

func TestEnrollmentsStayWithTheirPractice(t *testing.T) {
	e := newEnv(t)
	e.put(e.As(e.doula), e.doula.ID, program, activeNY())
	other := newEnv(t)

	if got := other.ready(program, "2027-03-10"); got.Ready || got.Reasons[0].Code != programenrollment.ReasonNotEnrolled {
		t.Fatalf("another Practice sees %+v", got)
	}
}

func TestEveryProgramIsInTheRatesFileWithAClearinghouse(t *testing.T) {
	f := payerrates.Must()
	for _, p := range programenrollment.Programs(f) {
		payer, ok := f.Payer(p.PayerID)
		if !ok || payer.Clearinghouse == nil {
			t.Fatalf("program %q is not a claims-capable payer", p.PayerID)
		}
	}
}

func TestTheActionsAreMembershipActions(t *testing.T) {
	want := map[activity.MembershipAction]bool{
		activity.ActionProgramEnrollmentRecorded: false, activity.ActionCertificationStatementRecorded: false,
		activity.ActionCertificationStatementRemoved: false,
	}
	for _, a := range activity.MembershipActions() {
		if _, ok := want[a]; ok {
			want[a] = true
		}
	}
	for a, found := range want {
		if !found {
			t.Fatalf("%s is not in MembershipActions", a)
		}
	}
}

func expectForbidden(t *testing.T, method, url string, opts ...reqtest.Option) {
	t.Helper()
	if got := apierrtest.Expect(t, method, url, http.StatusForbidden, opts...).Code; got != apierr.CodeForbidden {
		t.Fatalf("code = %q, want %q", got, apierr.CodeForbidden)
	}
}

func expectField(t *testing.T, method, url string, status int, code apierr.Code, field string, opts ...reqtest.Option) {
	t.Helper()
	got := apierrtest.Expect(t, method, url, status, opts...)
	if got.Code != code || got.Details[field] == "" {
		t.Fatalf("error = %+v, want %q with a message under %q", got, code, field)
	}
}

func TestAMalformedBodyIsRefused(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.enrollmentURL(e.doula.ID, program), http.StatusBadRequest, e.As(e.doula), reqtest.RawJSON([]byte(`{`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.certURL(e.doula.ID), http.StatusBadRequest, e.As(e.doula), reqtest.RawJSON([]byte(`{`)))
}

func TestReady_ForSomeoneWithNoMembershipIsNotEnrolled(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAdmin(t)

	got, err := programenrollment.Ready(t.Context(), tx, e.Practice.ID, "00000000-0000-0000-0000-000000000001", "", program, "2027-03-10", "2027-03-10")

	if err != nil || got.Ready || got.Reasons[0].Code != programenrollment.ReasonNotEnrolled {
		t.Fatalf("got %+v, %v, want not enrolled", got, err)
	}
}

func TestStatementStops_AsksOnlyThePayerWithTheRuleAndJudgesTheDayOfSending(t *testing.T) {
	e := newEnv(t)
	stops := func(staffID, payerID, sentOn string) string {
		t.Helper()
		reason, stopped, err := programenrollment.StatementStops(t.Context(), e.DB.BeginAdmin(t), e.Practice.ID,
			programenrollment.Sending{StaffID: staffID, PayerID: payerID, SentOn: sentOn})
		if err != nil {
			t.Fatalf("StatementStops: %v", err)
		}
		if stopped != (reason.Code != "") {
			t.Fatalf("stopped = %v with reason %+v", stopped, reason)
		}
		return reason.Code
	}

	if got := stops(e.doula.ID, program, "2027-03-10"); got != programenrollment.ReasonNoCertification {
		t.Fatalf("with no date = %q", got)
	}
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2027-01-20")
	for sentOn, want := range map[string]string{"2028-01-14": "", "2028-01-16": programenrollment.ReasonCertificationExpired} {
		if got := stops(e.doula.ID, program, sentOn); got != want {
			t.Fatalf("sent %s = %q, want %q", sentOn, got, want)
		}
	}
	if got := stops(e.doula.ID, plan, "2028-01-16"); got != "" {
		t.Fatalf("a plan = %q, want no question of a statement", got)
	}
	if got := stops("00000000-0000-0000-0000-000000000001", program, "2027-03-10"); got != "" {
		t.Fatalf("somebody with no Membership = %q, want not judged", got)
	}
}

func TestCertification_AZoneThatWillNotLoadWritesNothing(t *testing.T) {
	e := newEnv(t)
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Nowhere/Atlantis")

	reqtest.ExpectStatus(t, http.MethodPut, e.certURL(e.doula.ID), http.StatusInternalServerError, e.As(e.doula),
		reqtest.JSON(programenrollment.CertificationRequest{SignedOn: "2027-01-15"}))

	if got := e.acts("certification_statement_recorded"); got != 0 {
		t.Fatalf("activity rows = %d, want none", got)
	}
}

func TestDepartedEnrollments_ADeletedLoginLeavesOneWithEachPractice(t *testing.T) {
	e := newEnv(t)
	other := fixture.Practice(t, e.DB)
	fixture.Staff(t, e.DB, other, fixture.Owner())
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, '{doula}', 'employee')`, other.ID, e.doula.ID)
	e.Exec(`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status)
	        SELECT practice_id, id, $2, 'applied' FROM practice_memberships WHERE staff_id = $1`, e.doula.ID, program)

	e.DeleteLogin(e.doula)

	for name, practiceID := range map[string]string{"the first": e.Practice.ID, "the other": other.ID} {
		if n := testdb.Scalar[int](t, e.DB.Admin,
			`SELECT count(*) FROM departed_program_enrollments WHERE practice_id = $1 AND staff_id = $2 AND payer_id = $3`, practiceID, e.doula.ID, program); n != 1 {
			t.Errorf("%s Practice keeps %d, want 1", name, n)
		}
	}
}
