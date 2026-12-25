package programenrollment_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	payerMCDNY = "MCDNY"
	renewedOn  = "2027-02-01"
	// lastGoodDay is a statement's signed on 2027-01-15.
	lastGoodDay = "2028-01-14"
)

func (e *env) groupCertURL() string {
	return e.PracticeURL("/billing-setup/certification-statement")
}

func (e *env) signGroup(who reqtest.Option, signedOn string) programenrollment.Grid {
	e.T.Helper()
	return reqtest.Expect[programenrollment.Grid](e.T, http.MethodPut, e.groupCertURL(), http.StatusOK, who,
		reqtest.JSON(programenrollment.CertificationRequest{SignedOn: signedOn}))
}

func (e *env) checkStops(payerID, on string) string {
	e.T.Helper()
	got, err := programenrollment.CheckStops(e.T.Context(), e.DB.BeginAdmin(e.T), e.Practice.ID, payerID, on)
	if err != nil {
		e.T.Fatalf("CheckStops: %v", err)
	}
	return got
}

func TestARenewalKeepsTheEarlierDates(t *testing.T) {
	e := newEnv(t)
	e.sign(e.As(e.doula), e.doula.ID, "2026-01-10")

	rec := e.sign(e.As(e.doula), e.doula.ID, renewedOn)

	if want := []string{renewedOn, "2026-01-10"}; !slices.Equal(rec.Certification.Dates, want) || rec.Certification.SignedOn != want[0] || rec.Certification.DueOn != "2028-01-31" {
		t.Fatalf("certification = %+v, want both dates, newest first", rec.Certification)
	}
	if got := e.unsign(e.SignedIn, e.doula.ID, renewedOn).Certification; got.SignedOn != "2026-01-10" {
		t.Fatalf("certification = %+v, want the earlier date once the newer is removed", got)
	}
}

func TestADateCannotBeRemovedByAnotherDoulaOrFromNobodyOrWhenItIsNotADate(t *testing.T) {
	e := newEnv(t)
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")

	expectForbidden(t, http.MethodDelete, e.certURL(e.doula.ID)+"/2027-01-15", e.As(e.Colleague(fixture.Doula())))
	reqtest.ExpectStatus(t, http.MethodDelete, e.certURL("00000000-0000-0000-0000-000000000001")+"/2027-01-15", http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, e.certURL(e.doula.ID)+"/soon", http.StatusBadRequest, e.SignedIn)

	if got := e.acts("certification_statement_removed"); got != 0 {
		t.Fatalf("activity rows = %d, want none", got)
	}
}

func TestTheGroupsOwnStatement_IsRecordedKeptAndRemovedWithWhoAndWhen(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())

	e.signGroup(e.As(admin), renewedOn)
	grid := e.signGroup(e.As(admin), renewedOn)

	if want := []string{renewedOn, startDate}; grid.GroupCertification == nil || !slices.Equal(grid.GroupCertification.Dates, want) || grid.GroupCertification.DueOn != "2028-01-31" {
		t.Fatalf("group certification = %+v, want %v", grid.GroupCertification, want)
	}
	acts := func(action string) []string {
		return testdb.Column[string](t, e.DB.Admin,
			`SELECT actor_staff_id || ' ' || (diff->>'signedOn') FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND action = $2`, e.Practice.ID, action)
	}
	if got, want := acts("group_certification_statement_recorded"), []string{admin.ID + " 2027-02-01"}; !slices.Equal(got, want) {
		t.Fatalf("recorded = %v, want %v", got, want)
	}

	grid = reqtest.Expect[programenrollment.Grid](t, http.MethodDelete, e.groupCertURL()+"/2027-02-01", http.StatusOK, e.SignedIn)
	if grid.GroupCertification.SignedOn != startDate {
		t.Fatalf("group certification = %+v, want the earlier date left", grid.GroupCertification)
	}
	if got, want := acts("group_certification_statement_removed"), []string{e.Staff.ID + " 2027-02-01"}; !slices.Equal(got, want) {
		t.Fatalf("removed = %v, want %v", got, want)
	}
}

func TestTheGroupsOwnStatement_Refusals(t *testing.T) {
	e := newEnv(t)
	body := reqtest.JSON(programenrollment.CertificationRequest{SignedOn: startDate})

	expectForbidden(t, http.MethodPut, e.groupCertURL(), e.As(e.doula), body)
	expectForbidden(t, http.MethodDelete, e.groupCertURL()+"/"+startDate, e.As(e.doula))
	expectField(t, e.groupCertURL(), "signedOn", e.SignedIn,
		reqtest.JSON(programenrollment.CertificationRequest{SignedOn: "2027-03-11"}))

	e.billingNPI(doulaNPI)
	if got := apierrtest.Expect(t, http.MethodPut, e.groupCertURL(), http.StatusConflict, e.SignedIn, body).Message; got != programenrollment.MsgNoGroup {
		t.Fatalf("message = %q", got)
	}
	grid := reqtest.Expect[programenrollment.Grid](t, http.MethodGet, e.PracticeURL("/billing-setup/program-enrollments"), http.StatusOK, e.SignedIn)
	if grid.GroupCertification != nil {
		t.Fatalf("group certification = %+v, want none asked of a doula who bills as an individual", grid.GroupCertification)
	}
}

func TestReady_AsksTheGroupForItsOwnStatementAndAPlanDoesNot(t *testing.T) {
	e := newEnv(t)
	for _, payerID := range []string{program, plan} {
		e.put(e.As(e.doula), e.doula.ID, payerID, activeNY())
	}
	e.sign(e.As(e.doula), e.doula.ID, "2027-01-15")
	testdb.SignStatements(t, e.DB, e.Practice.ID, "")

	if got := e.reasons(program, "2027-03-10"); !slices.Equal(got, []string{programenrollment.ReasonGroupNoCertification}) {
		t.Fatalf("reasons = %v, want the group's statement", got)
	}
	if got := e.reasons(plan, "2027-03-10"); len(got) != 0 {
		t.Fatalf("a plan's reasons = %v, want none", got)
	}
}

func TestCheckStops_JudgesTheBillingProvidersStatement(t *testing.T) {
	e := newEnv(t)
	const on = "2027-03-10"

	if got := e.checkStops(payerMCDNY, on); got != "" {
		t.Fatalf("a group with a current statement, a doula with none = %q, want nothing", got)
	}
	want := "Your group: Certification Statement expired January 2, 2028. Sign a new one and enter its date in Claims in Settings"
	if got := e.checkStops(payerMCDNY, "2028-01-01"); got != "" {
		t.Fatalf("on the last good day = %q, want nothing", got)
	}
	if got := e.checkStops(payerMCDNY, "2028-01-02"); got != want {
		t.Fatalf("on the anniversary = %q, want %q", got, want)
	}
	if got := e.checkStops("11315", "2028-01-03"); got != "" {
		t.Fatalf("a plan = %q, want nothing", got)
	}

	e.billingNPI(doulaNPI)
	want = doulaName + ": No Certification Statement on file. Enter the date signed in Program enrollments"
	if got := e.checkStops(payerMCDNY, on); got != want {
		t.Fatalf("an individual with none = %q, want %q", got, want)
	}
	e.billingNPI("")
	if got := e.checkStops(payerMCDNY, on); got != "" {
		t.Fatalf("no billing NPI = %q, want not judged", got)
	}
}

func TestReason_SaysWhoseStatementAndWhichDay(t *testing.T) {
	for code, want := range map[string]struct{ group, gap bool }{
		programenrollment.ReasonNoCertification:      {false, false},
		programenrollment.ReasonCertificationExpired: {false, false},
		programenrollment.ReasonCertificationGap:     {false, true},
		programenrollment.ReasonGroupNoCertification: {true, false},
		programenrollment.ReasonGroupExpired:         {true, false},
		programenrollment.ReasonGroupGap:             {true, true},
		programenrollment.ReasonNotEnrolled:          {false, false},
	} {
		r := programenrollment.Reason{Code: code}
		if r.OfGroup() != want.group || r.IsGap() != want.gap {
			t.Errorf("%s: of a group %v and a gap %v, want %+v", code, r.OfGroup(), r.IsGap(), want)
		}
	}
}
