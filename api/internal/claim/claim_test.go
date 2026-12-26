package claim_test

import (
	"fmt"
	"net/http"
	"os"
	"regexp"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	groupNPI  = "1234567893"
	doulaNPI  = "1245319599"
	visitDay  = "2027-03-10"
	doulaName = "Maya Chen"
	// visitCharge is above every New York rate for a Visit.
	visitCharge = 12000

	diagnosisPrenatal = "Z32.2"
	restOfState       = "rest-of-state"

	timelyDay  = "2027-06-08"
	zipProblem = "Billing provider address needs a ZIP+4"
	msgDown    = "down"
	msgSlow    = "slow"
	noSuchID   = "00000000-0000-0000-0000-000000000000"
)

// today is the instant every Scene here runs at: noon Eastern on 2027-03-20.
var today = time.Date(2027, 3, 20, 16, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
	fake           *clearinghouse.Fake
	registry       *clearinghouse.Registry
	eligibilityOff *atomic.Bool
	// now is when the payer answers and the outbox drains; moveTo changes it.
	now time.Time
	// tick is how far the webhook's clock moves each time it is read.
	tick time.Duration
}

func (e *env) tickingClock() time.Time {
	e.now = e.now.Add(e.tick)
	return e.now
}

// newEnv is an Owner who is also a Doula, at a Brooklyn Practice with a Rochester Client, ready to
// bill New York Medicaid: the agreement accepted, live claims and remittance enrollments, her
// Program enrollment, her Certification Statement and the group's, and a confirmed Payer on the
// Engagement. A test breaks one thing and reads the Problem it names.
func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	return newEnvAs(t, ownerDoula(), opts...)
}

func ownerDoula() []fixture.StaffOption {
	return []fixture.StaffOption{fixture.Owner(), fixture.Doula(), fixture.StaffName(doulaName)}
}

// running is the tests already parallel: a test may want two Practices.
var running sync.Map

// newEnvAs is newEnv with a different Staff member at the screen. An Owner
// who is not her accepts the agreement. The test then runs beside the others:
// each has its own database, and one after another they pass go test's
// 10-minute limit on a CI runner. A test that changes something the
// whole process shares, such as the logger's output, uses serialEnvAs.
func newEnvAs(t *testing.T, staff []fixture.StaffOption, opts ...fixture.SceneOption) *env {
	t.Helper()
	if _, again := running.LoadOrStore(t, true); !again {
		t.Parallel()
	}
	return serialEnvAs(t, staff, opts...)
}

func serialEnvAs(t *testing.T, staff []fixture.StaffOption, opts ...fixture.SceneOption) *env {
	t.Helper()
	fake := clearinghouse.NewFake()
	registry := clearinghouse.NewRegistry()
	off := &atomic.Bool{}
	mounts := fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		claim.Mount(g, ir, claim.WithEligibility(engagement.NewEligibility(fake, liveEnrollment{off: off})), claim.WithClearinghouse(fake, registry))
	})
	all := append([]fixture.SceneOption{
		fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)), fixture.SignedInAs(staff...),
		fixture.WithEngagement(fixture.DueDate("2027-06-01")), fixture.At(today),
		fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
			claimsagreement.Mount(g, ir)
			activityfeed.Mount(g)
		})),
	}, opts...)
	e := &env{Scene: fixture.NewScene(t, mounts, all...), fake: fake, registry: registry, eligibilityOff: off, now: today}
	e.Exec(`UPDATE practices SET billing_npi = $1, billing_name = 'Test Doulas LLC', billing_ein = '123456789', billing_phone = '585-555-0100',
	        billing_address_line1 = '1 Test Street', billing_address_locality = 'Brooklyn', billing_address_region = 'NY', billing_address_postal_code = '11201-1234' WHERE id = $2`, groupNPI, e.Practice.ID)
	e.Exec(`UPDATE staff SET npi = $1 WHERE id = $2`, doulaNPI, e.Staff.ID)
	e.Exec(`UPDATE clients SET family_name = 'Okafor', date_of_birth = '1992-04-01', address_line1 = '2 Test Street', address_locality = 'Rochester', address_region = 'NY',
	        address_postal_code = '14604' WHERE id = $1`, e.Engagement.Client.ID)
	e.enrollDoula(e.Staff.ID, medicaidNY)
	e.signGroupStatement("2027-01-05")
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, live_from)
	        VALUES ($1, 'medicaid-ny', 'claims', 'live', now(), now(), '2027-01-02'), ($1, 'medicaid-ny', 'remittance', 'live', now(), now(), '2027-01-02')`, e.Practice.ID)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/billing-setup/agreement"), http.StatusOK, e.As(e.Colleague(fixture.Owner())),
		reqtest.JSON(claimsagreement.AcceptRequest{BAAVersion: claimsagreement.BAAVersion, ConsentVersion: claimsagreement.ConsentVersion}))
	e.payer("medicaid_ffs", medicaidNY, "2027-01-01", true)
	e.charge("T1032", "visit", visitCharge)
	e.charge("T1033", "birth", 90000)
	return e
}

// charge sets what the Practice asks for one unit of a service.
func (e *env) charge(code, unit string, cents int) {
	e.T.Helper()
	e.Exec(`INSERT INTO practice_claim_charges (practice_id, procedure_code, unit, amount_cents) VALUES ($1, $2, $3, $4)
	        ON CONFLICT (practice_id, procedure_code, modifiers, unit) DO UPDATE SET amount_cents = EXCLUDED.amount_cents`, e.Practice.ID, code, unit, cents)
}

func (e *env) secondDoula() fixture.StaffRecord {
	e.T.Helper()
	second := e.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman"))
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, second.ID)
	e.enrollDoula(second.ID, medicaidNY)
	return second
}

func (e *env) enrollDoula(staffID, payerID string) {
	e.T.Helper()
	testdb.SignStatements(e.T, e.DB, e.Practice.ID, staffID, "2027-01-05")
	e.Exec(`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status, effective_from, group_npi)
	        SELECT $1, id, $3, 'active', '2027-01-02', $4 FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
		e.Practice.ID, staffID, payerID, groupNPI)
}

// payer records who pays from a date and, when confirmed, the covered check
// that confirmed it.
func (e *env) payer(kind, plan, from string, confirmed bool) {
	e.T.Helper()
	id := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
		 VALUES ($1, $2, $3, CASE WHEN $3 LIKE 'medicaid%' THEN 'NY' END, NULLIF($4, ''), 'AB12345C', 'F', $5) RETURNING id`,
		e.Practice.ID, e.Engagement.ID, kind, plan, from)
	if confirmed {
		e.check(id, "covered")
	}
}

func (e *env) clearPayers() {
	e.T.Helper()
	e.Exec(`UPDATE payer_periods SET confirmed_by_check_id = NULL WHERE engagement_id = $1`, e.Engagement.ID)
	e.Exec(`DELETE FROM eligibility_checks WHERE engagement_id = $1`, e.Engagement.ID)
	e.Exec(`DELETE FROM payer_periods WHERE engagement_id = $1`, e.Engagement.ID)
}

func (e *env) check(periodID, outcome string) {
	e.T.Helper()
	e.Exec(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome)
	        VALUES ($1, $2, $3, now(), '2027-03-01', 'MCDNY', $4)`, e.Practice.ID, e.Engagement.ID, periodID, outcome)
	if outcome == "covered" {
		e.Exec(`UPDATE payer_periods SET confirmed_by_check_id = (SELECT id FROM eligibility_checks WHERE payer_period_id = $1) WHERE id = $1`, periodID)
	}
}

func (e *env) visit(at string, minutes int) string {
	e.T.Helper()
	return e.visitBy(e.Engagement.ID, e.Staff.ID, at, minutes)
}

func (e *env) visitBy(engagementID, staffID, at string, minutes int) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, started_at, duration_minutes, place)
		 VALUES ($1, $2, $3::timestamptz, $3::timestamptz, NULLIF($4, 0), 'home') RETURNING id`, engagementID, staffID, at+"T15:00:00Z", minutes)
}

func (e *env) endPregnancy(day string) {
	e.T.Helper()
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = $1 WHERE id = $2`, day, e.Engagement.ID)
}

func (e *env) base() string { return e.PracticeURL("/engagements/" + e.Engagement.ID + "/claims") }

func (e *env) draft(visitIDs ...string) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.base(), http.StatusCreated, e.SignedIn, reqtest.JSON(claim.CreateRequest{VisitIDs: visitIDs}))
}

func (e *env) draftRefused(want int, visitIDs ...string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.base(), want, e.SignedIn, reqtest.JSON(claim.CreateRequest{VisitIDs: visitIDs}))
}

func (e *env) read(claimID string) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodGet, e.base()+"/"+claimID, http.StatusOK, e.SignedIn)
}

// jscpd:ignore-start -- the same one-line Activity count both screens' specs ask of their own env
func (e *env) activityCount(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = $1 AND subject_id = $2`, action, e.Engagement.ID)
}

// jscpd:ignore-end

func codes(v claim.View) []string {
	out := []string{}
	for _, p := range v.Problems {
		out = append(out, p.Code)
	}
	return out
}

func (e *env) wantCodes(v claim.View, want ...string) {
	e.T.Helper()
	got := codes(v)
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		e.T.Fatalf("problems = %v, want %v (%+v)", got, want, v.Problems)
	}
}

func TestDraft_FillsALineFromTheRatesFileAndIsReadyToSend(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))

	e.wantCodes(v)
	if len(v.Lines) != 1 {
		t.Fatalf("lines = %+v", v.Lines)
	}
	l := v.Lines[0]
	if l.ServiceDate != visitDay || l.ProcedureCode != "T1032" || l.Units != 1 || l.PlaceOfService != "12" || l.DiagnosisCode != diagnosisPrenatal {
		t.Fatalf("line = %+v", l)
	}
	if l.RenderingName != doulaName || l.RenderingNPI == nil || *l.RenderingNPI != doulaNPI {
		t.Fatalf("rendering = %+v", l)
	}
	if l.Region != restOfState || l.RateCents == nil || *l.RateCents != 8437 || l.ExpectedCents == nil || *l.ExpectedCents != 8437 {
		t.Fatalf("price = %+v", l)
	}
	if l.RateEffectiveFrom == nil || *l.RateEffectiveFrom != "2024-03-01" || len(l.Limits) != 3 || l.PayerID != medicaidNY {
		t.Fatalf("checked against = %+v", l)
	}
	if l.TimelyBy == nil || *l.TimelyBy != timelyDay || l.DaysLeft == nil || *l.DaysLeft != 80 {
		t.Fatalf("deadline = %v days left %v", l.TimelyBy, l.DaysLeft)
	}
	if v.Version != 1 || v.FrequencyCode != "1" || v.Status != "draft" || v.EnrollmentPending {
		t.Fatalf("version = %+v", v)
	}
	if !regexp.MustCompile(`^[A-Z0-9]{1,17}$`).MatchString(v.PatientControlNumber) {
		t.Fatalf("patient control number %q", v.PatientControlNumber)
	}
	if len(v.Warnings) != 0 {
		t.Fatalf("warnings = %v, want none", v.Warnings)
	}
	if e.activityCount("claim_drafted") != 1 {
		t.Fatal("want one claim_drafted entry")
	}
	if got := e.read(v.ClaimID); got.VersionID != v.VersionID || len(got.Lines) != 1 {
		t.Fatalf("read back = %+v", got)
	}
	list := reqtest.Expect[claim.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].LineCount != 1 || list.Items[0].ClaimID != v.ClaimID ||
		list.Items[0].FirstServiceDate != visitDay || list.Items[0].LastServiceDate != visitDay ||
		list.Items[0].ExpectedCents == nil || *list.Items[0].ExpectedCents != 8437 {
		t.Fatalf("list = %+v", list)
	}
}

func TestDraft_ANewYorkCityClientIsPricedForNewYorkCity(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET billing_address_locality = 'Rochester' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE clients SET address_postal_code = '11201-1234' WHERE id = $1`, e.Engagement.Client.ID)

	l := e.draft(e.visit(visitDay, 45)).Lines[0]
	if l.Region != "nyc" || *l.RateCents != 9375 || l.RegionPlace == nil || *l.RegionPlace != "11201" {
		t.Fatalf("line = %+v", l)
	}
}

func TestDraft_ANewYorkCityBirthIsPricedForNewYorkCity(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE clients SET address_postal_code = '10025' WHERE id = $1`, e.Engagement.Client.ID)
	e.endPregnancy(visitDay)

	l := e.draft(e.visit(visitDay, 0)).Lines[0]
	if l.Region != "nyc" || *l.RateCents != 75000 {
		t.Fatalf("birth line = %+v", l)
	}
}

func TestDraft_ARochesterClientOfABrooklynPracticeIsPricedForTheRestOfTheState(t *testing.T) {
	e := newEnv(t)

	l := e.draft(e.visit(visitDay, 45)).Lines[0]
	if l.Region != restOfState || *l.RateCents != 8437 || l.RegionPlace == nil || *l.RegionPlace != "14604" {
		t.Fatalf("line = %+v", l)
	}
}

func TestDraft_ANassauClientOfABrooklynPracticeIsPricedForTheRestOfTheState(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE clients SET address_postal_code = '11001' WHERE id = $1`, e.Engagement.Client.ID)

	l := e.draft(e.visit(visitDay, 45)).Lines[0]
	if l.Region != restOfState || *l.RateCents != 8437 {
		t.Fatalf("line = %+v", l)
	}
}

func TestDraft_WithNoClientZIPNamesTheMissingZIP(t *testing.T) {
	for _, zip := range []string{"NULL", "''", "'Brooklyn'"} {
		t.Run(zip, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`UPDATE clients SET address_postal_code = `+zip+` WHERE id = $1`, e.Engagement.Client.ID)

			v := e.draft(e.visit(visitDay, 45))
			e.wantCodes(v, claim.CodeClientZIPMissing)
			if v.Lines[0].Region != "" || v.Lines[0].RateCents != nil || v.Lines[0].RegionPlace != nil {
				t.Fatalf("priced with no region: %+v", v.Lines[0])
			}
		})
	}
}

func TestDraft_ABirthLineNeedsHerAttestationAndOnlyShesCanGiveIt(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	v := e.draft(e.visit(visitDay, 0))

	l := v.Lines[0]
	if l.ProcedureCode != "T1033" || l.PlaceOfService != "12" || l.DiagnosisCode != diagnosisPrenatal || *l.RateCents != 67500 {
		t.Fatalf("birth line = %+v", l)
	}
	e.wantCodes(v, claim.CodeBirthAttestationNeeded)

	other := e.Colleague(fixture.Admin())
	attest := e.base() + "/" + v.ClaimID + "/lines/" + l.LineID + "/practitioner-attestation"
	reqtest.ExpectStatus(t, http.MethodPut, attest, http.StatusForbidden, e.As(other))

	done := reqtest.Expect[claim.View](t, http.MethodPut, attest, http.StatusOK, e.SignedIn)
	e.wantCodes(done)
	if done.Lines[0].AttestedAt == nil || done.Lines[0].AttestedByName == nil || *done.Lines[0].AttestedByName != doulaName {
		t.Fatalf("attestation = %+v", done.Lines[0])
	}
	reqtest.ExpectStatus(t, http.MethodPut, attest, http.StatusOK, e.SignedIn)
	if e.activityCount("birth_attestation_recorded") != 1 {
		t.Fatal("pressing it again records nothing new")
	}
}

func TestDraft_ABirthLineAtAPayerThatAsksForNoAttestationHasNone(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	v := e.draft(e.visit(visitDay, 0))
	if !v.Lines[0].AsksAttestation {
		t.Fatal("New York's birth line asks for the attestation")
	}
	e.Exec(`UPDATE claim_lines SET payer_id = 'medicaid-nj' WHERE id = $1`, v.Lines[0].LineID)

	got := e.read(v.ClaimID)
	if got.Lines[0].AsksAttestation || slices.ContainsFunc(got.Problems, func(p claim.Problem) bool { return p.Code == claim.CodeBirthAttestationNeeded }) {
		t.Fatalf("line = %+v, problems = %+v, want no attestation asked for", got.Lines[0], got.Problems)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+v.Lines[0].LineID+"/practitioner-attestation", http.StatusConflict, e.SignedIn)
	if n := e.activityCount("birth_attestation_recorded"); n != 0 {
		t.Fatalf("%d attestations recorded, want none", n)
	}
}

func TestAttest_RefusesAVisitLineAndAMissingOne(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	line := e.base() + "/" + v.ClaimID + "/lines/" + v.Lines[0].LineID + "/practitioner-attestation"

	reqtest.ExpectStatus(t, http.MethodPut, line, http.StatusConflict, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/00000000-0000-0000-0000-000000000000/practitioner-attestation", http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/nope/practitioner-attestation", http.StatusBadRequest, e.SignedIn)
}

func TestDraft_APostpartumVisitCarriesZ323(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy("2027-03-01")

	if got := e.draft(e.visit(visitDay, 45)).Lines[0].DiagnosisCode; got != "Z32.3" {
		t.Fatalf("diagnosis = %q", got)
	}
}

func TestDraft_ARemovedAndStaleFactIsNamedNotSent(t *testing.T) {
	e := newEnv(t)
	short := e.visit("2027-03-01", 20)
	none := e.visit("2027-03-02", 0)

	v := e.draft(short, none)
	e.wantCodes(v, claim.CodeUnderMinimum, claim.CodeNoDuration)

	e.Exec(`UPDATE visits SET duration_minutes = 40 WHERE id = $1`, short)
	e.wantCodes(e.read(v.ClaimID), claim.CodeNoDuration)
}

func TestDraft_ANinthPerinatalVisitExceedsTheLimit(t *testing.T) {
	e := newEnv(t)
	ids := []string{}
	for day := 1; day <= 9; day++ {
		ids = append(ids, e.visit("2027-03-0"+string(rune('0'+day)), 45))
	}
	v := e.draft(ids...)

	e.wantCodes(v, claim.CodeLimitExceeded)
	if v.Problems[0].LineID != v.Lines[8].LineID {
		t.Fatalf("flagged %s, want the ninth line %s", v.Problems[0].LineID, v.Lines[8].LineID)
	}
}

func TestDraft_ASecondPerinatalVisitInADayExceedsTheLimit(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.draft(e.visit("2027-03-09", 45), e.visit(visitDay, 45), e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))

	e.wantCodes(v, claim.CodeLimitExceeded)
	if got, want := v.Problems[0], (claim.Problem{Code: claim.CodeLimitExceeded, LineID: v.Problems[0].LineID,
		Text: "New York Medicaid pays for 1 perinatal visit a day, and this is number 2 on Mar 10, 2027"}); got != want {
		t.Fatalf("problem = %+v, want %+v", got, want)
	}
}

func TestDraft_ADaysPerinatalVisitOnAnotherClaimCountsToo(t *testing.T) {
	e := newEnv(t)
	first := e.draft(e.visit(visitDay, 45))
	e.send(first.ClaimID, http.StatusOK, claim.SendRequest{})
	e.wantCodes(e.draft(e.visit(visitDay, 60)), claim.CodeLimitExceeded)
}

func TestDraft_APerinatalVisitAndTheBirthAreBothPaidInOneDay(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	birth, after := e.visit(visitDay, 300), e.visit(visitDay, 45)
	e.Exec(`UPDATE visits SET recorded_type = 'postpartum' WHERE id = $1`, after)
	v := e.draft(birth, after)
	for i := range v.Lines {
		if v.Lines[i].AsksAttestation {
			e.attest(v, i)
		}
	}
	e.wantCodes(e.read(v.ClaimID))
}

func TestDraft_TheLimitCountsEveryEngagementOfTheSameClientAndPregnancy(t *testing.T) {
	e := newEnv(t)
	second := e.AnotherEngagement(fixture.ForClient(e.Engagement.Client), fixture.DueDate("2027-06-20"))
	e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, effective_from) VALUES ($1, $2, 'medicaid_ffs', 'NY', '2027-01-01')`, e.Practice.ID, second.ID)
	ids := []string{}
	for day := 1; day <= 8; day++ {
		ids = append(ids, e.visit("2027-03-0"+string(rune('0'+day)), 45))
	}
	e.wantCodes(e.draft(ids...))

	late := e.visitBy(second.ID, e.Staff.ID, "2027-03-09", 45)
	v := reqtest.Expect[claim.View](t, http.MethodPost, e.PracticeURL("/engagements/"+second.ID+"/claims"), http.StatusCreated, e.SignedIn,
		reqtest.JSON(claim.CreateRequest{VisitIDs: []string{late}}))
	e.wantCodes(v, claim.CodeLimitExceeded, claim.CodePayerNotConfirmed)
}

func TestDraft_WhileEnrollmentIsPendingItStandsAndShowsDaysLeft(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE payer_enrollments SET status = 'provisioning', live_from = NULL WHERE practice_id = $1`, e.Practice.ID)

	v := e.draft(e.visit(visitDay, 45))
	e.wantCodes(v, claim.CodeEnrollmentNotLive, claim.CodeRemittanceNotLive)
	if !v.EnrollmentPending || v.Lines[0].DaysLeft == nil || *v.Lines[0].DaysLeft != 80 {
		t.Fatalf("pending = %v, days left %v", v.EnrollmentPending, v.Lines[0].DaysLeft)
	}
}

func TestDraft_EachReadyToBillFailureIsNamed(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE program_enrollments SET status = 'applied' WHERE practice_id = $1`, e.Practice.ID)
	e.signStatement()
	e.Exec(`UPDATE staff SET npi = NULL WHERE id = $1`, e.Staff.ID)

	e.wantCodes(e.draft(e.visit(visitDay, 45)), "doula_applied", "doula_no_certification_statement", claim.CodeRenderingNPIMissing)
}

func TestDraft_ThePayerMustBeConfirmedAndOnlyAnOutageCanBeOverridden(t *testing.T) {
	cases := map[string]struct {
		outcome     string
		code        string
		overridable bool
	}{
		"never checked": {"", claim.CodePayerNotConfirmed, false},
		"outage":        {"failed", claim.CodePayerNotConfirmed, true},
		"not covered":   {"not_covered", claim.CodePayerNotCovered, false},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`UPDATE payer_periods SET confirmed_by_check_id = NULL WHERE engagement_id = $1`, e.Engagement.ID)
			e.Exec(`DELETE FROM eligibility_checks WHERE engagement_id = $1`, e.Engagement.ID)
			if tc.outcome != "" {
				e.check(testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM payer_periods WHERE engagement_id = $1`, e.Engagement.ID), tc.outcome)
			}
			v := e.draft(e.visit(visitDay, 45))
			e.wantCodes(v, tc.code)
			if v.Problems[0].Overridable != tc.overridable {
				t.Fatalf("overridable = %v", v.Problems[0].Overridable)
			}
		})
	}
}

func TestDraft_WithoutTheAgreementItNamesIt(t *testing.T) {
	e := newEnv(t)
	e.Exec(`DELETE FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND action LIKE 'claims_agreement%'`, e.Practice.ID)
	e.Exec(`DELETE FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND action LIKE 'baa%'`, e.Practice.ID)

	v := e.draft(e.visit(visitDay, 45))
	if !slices.Contains(codes(v), claim.CodeAgreementRequired) {
		t.Fatalf("problems = %v, want the agreement named", codes(v))
	}
}

func TestDraft_APayerChangedAfterDraftingIsNamed(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	e.Exec(`UPDATE payer_periods SET kind = 'tricare', jurisdiction = NULL WHERE engagement_id = $1`, e.Engagement.ID)
	e.wantCodes(e.read(v.ClaimID), claim.CodePayerChanged)

	e.Exec(`DELETE FROM claim_lines WHERE version_id = $1`, v.VersionID)
	e.clearPayers()
	e.wantCodes(e.read(v.ClaimID))
}

func TestDraft_ThePayerGoneFromTheDateIsNamed(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	e.Exec(`UPDATE payer_periods SET effective_from = '2027-04-01' WHERE engagement_id = $1`, e.Engagement.ID)
	e.wantCodes(e.read(v.ClaimID), claim.CodeNoPayer)
}

func TestDraft_ARateNotInTheFileForTheDateIsNamed(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE payer_periods SET effective_from = '2023-01-01' WHERE engagement_id = $1`, e.Engagement.ID)
	e.wantCodes(e.draft(e.visit("2023-06-01", 45)), claim.CodeNoRate, claim.CodeRecommendationNeeded, "doula_not_started", codeStatementGap, codeGroupGap)
}

func TestDraft_AManagedCarePlanWarnsItsRateIsNotPublishedAndShowsItsOwnDeadline(t *testing.T) {
	e := newEnv(t)
	e.onPlan("mmc-ny-fidelis", clearinghouse.TransactionRemittance)

	v := e.draft(e.visit(visitDay, 45), e.visit("2027-03-11", 45))
	e.wantCodes(v)
	l := v.Lines[0]
	if l.ExpectedCents != nil || l.RateCents != nil || l.TimelyBy == nil || *l.TimelyBy != "2027-06-08" || l.PayerID != "mmc-ny-fidelis" {
		t.Fatalf("line = %+v", l)
	}
	if !slices.Contains(v.Warnings, l.PayerName+" has not published its rate, so no expected amount shows") {
		t.Fatalf("warnings = %v", v.Warnings)
	}
}

func TestDraft_RefusesWhatCannotBeFilled(t *testing.T) {
	e := newEnv(t)
	visitID := e.visit(visitDay, 45)

	e.draftRefused(http.StatusBadRequest)
	e.draftRefused(http.StatusBadRequest, "nope")
	e.draftRefused(http.StatusBadRequest, "00000000-0000-0000-0000-000000000000")
	reqtest.ExpectStatus(t, http.MethodPost, e.base(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{"visitIds":[`+manyUUIDs(51)+`]}`)))
	reqtest.ExpectStatus(t, http.MethodPost, e.base(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))

	e.clearPayers()
	e.draftRefused(http.StatusConflict, visitID)
	e.payer("tricare", "", "2027-01-01", false)
	e.draftRefused(http.StatusConflict, visitID)
	e.clearPayers()
	e.payer("medicaid_managed_care", "", "2027-01-01", false)
	e.draftRefused(http.StatusConflict, visitID)
}

func manyUUIDs(n int) string {
	out := ""
	for i := range n {
		if i > 0 {
			out += ","
		}
		out += fmt.Sprintf(`"00000000-0000-0000-0000-%012d"`, i)
	}
	return out
}

func TestDraft_ToTwoPayersIsRefused(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE payer_periods SET effective_to = '2027-03-05' WHERE engagement_id = $1`, e.Engagement.ID)
	e.payer("medicaid_managed_care", "mmc-ny-fidelis", "2027-03-06", true)
	first, second := e.visit("2027-03-02", 45), e.visit("2027-03-08", 45)

	e.draftRefused(http.StatusConflict, first, second)
}

func TestDraft_AVisitOnAnotherEngagementIsRefused(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement()

	e.draftRefused(http.StatusBadRequest, e.visitBy(other.ID, e.Staff.ID, visitDay, 45))
}

func TestOneVisitOneBillingRecord_ClaimAndSuperbillRefuseEachOther(t *testing.T) {
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(superbill.Mount)))
	onClaim, onSuperbill := e.visit("2027-03-01", 45), e.visit("2027-03-02", 45)

	v := e.draft(onClaim)
	e.draftRefused(http.StatusConflict, onClaim)

	sbBase := e.PracticeURL("/engagements/" + e.Engagement.ID + "/superbills")
	draft := reqtest.Expect[superbill.DraftView](t, http.MethodPost, sbBase, http.StatusCreated, e.SignedIn)
	for _, l := range draft.Lines {
		if l.VisitID != nil && *l.VisitID == onClaim {
			t.Fatal("a Superbill draft picked up a Visit that is on a Claim")
		}
	}
	line := func(visitID string) superbill.LineRequest {
		return superbill.LineRequest{VisitID: &visitID, ServiceDate: "2027-03-02", ServiceType: superbill.Prenatal, ProcedureCode: "T1032",
			PlaceOfService: "12", DiagnosisCode: diagnosisPrenatal, ChargeCents: 5000}
	}
	reqtest.ExpectStatus(t, http.MethodPut, sbBase+"/"+draft.SuperbillID+"/lines", http.StatusConflict, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line(onClaim)}}))
	reqtest.ExpectStatus(t, http.MethodPut, sbBase+"/"+draft.SuperbillID+"/lines", http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line(onSuperbill)}}))

	e.draftRefused(http.StatusConflict, onSuperbill)

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, sbBase+"/"+draft.SuperbillID+"/lines", http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{line(onClaim)}}))
}

func TestDelete_FreesTheVisitsAndIsRecordedButNotOnceSent(t *testing.T) {
	e := newEnv(t)
	visitID := e.visit(visitDay, 45)
	v := e.draft(visitID)

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+v.ClaimID, http.StatusNotFound, e.SignedIn)
	if e.activityCount("claim_draft_deleted") != 1 {
		t.Fatal("want one claim_draft_deleted entry")
	}

	again := e.draft(visitID)
	e.Exec(`UPDATE claim_versions SET status = 'frozen', frozen_at = now(), frozen_by = $2 WHERE id = $1`, again.VersionID, e.Staff.ID)
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+again.ClaimID, http.StatusConflict, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+again.ClaimID+"/lines/"+again.Lines[0].LineID+"/practitioner-attestation", http.StatusConflict, e.SignedIn)
}

func TestAFrozenVersionIsNeverEdited(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	e.Exec(`UPDATE claim_versions SET status = 'frozen', frozen_at = now(), frozen_by = $2 WHERE id = $1`, v.VersionID, e.Staff.ID)

	for _, stmt := range []string{
		`UPDATE claim_lines SET units = 9 WHERE version_id = $1`,
		`DELETE FROM claim_lines WHERE version_id = $1`,
		`UPDATE claim_versions SET patient_control_number = 'CHANGED' WHERE id = $1`,
	} {
		if _, err := e.DB.Admin.ExecContext(t.Context(), stmt, v.VersionID); err == nil {
			t.Fatalf("%s: a frozen version was edited", stmt)
		}
	}
	if got := e.read(v.ClaimID); got.Status != "frozen" || got.Lines[0].Units != 1 {
		t.Fatalf("after = %+v", got)
	}
}

func TestWho_Acts(t *testing.T) {
	t.Run("an Admin who is not a Doula drafts any Visit", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.Admin()})
		e.Exec(`UPDATE staff SET npi = $1 WHERE id = $2`, doulaNPI, e.Staff.ID)
		e.draft(e.visit(visitDay, 45))
	})
	t.Run("a Doula drafts her own Visits and not another's", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.Doula()}, fixture.Attached())
		colleague := e.Colleague(fixture.Doula())
		e.draftRefused(http.StatusForbidden, e.visitBy(e.Engagement.ID, colleague.ID, visitDay, 45))
		mine := e.draft(e.visit(visitDay, 45))
		reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+mine.ClaimID, http.StatusNoContent, e.SignedIn)

		theirs := e.visitBy(e.Engagement.ID, colleague.ID, "2027-03-11", 45)
		both := reqtest.Expect[claim.View](t, http.MethodPost, e.base(), http.StatusCreated, e.As(colleague), reqtest.JSON(claim.CreateRequest{VisitIDs: []string{theirs}}))
		reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+both.ClaimID, http.StatusForbidden, e.SignedIn)
	})
	t.Run("a Staff member with no role is refused", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
		e.draftRefused(http.StatusForbidden, e.visit(visitDay, 45))
		reqtest.ExpectStatus(t, http.MethodGet, e.base(), http.StatusForbidden, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/00000000-0000-0000-0000-000000000000", http.StatusForbidden, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/00000000-0000-0000-0000-000000000000", http.StatusForbidden, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/00000000-0000-0000-0000-000000000000/check-status", http.StatusForbidden, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/00000000-0000-0000-0000-000000000000/refile", http.StatusForbidden, e.SignedIn,
			reqtest.Header("Idempotency-Key", "no-role-refile"))
		reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/00000000-0000-0000-0000-000000000000/lines/00000000-0000-0000-0000-000000000000/practitioner-attestation", http.StatusForbidden, e.SignedIn)
	})
	t.Run("a contractor Doula not where she holds no Attachment", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.Doula(), fixture.Contractor()})
		e.draftRefused(http.StatusNotFound, e.visit(visitDay, 45))
		reqtest.ExpectStatus(t, http.MethodGet, e.base(), http.StatusNotFound, e.SignedIn)
	})
	t.Run("a contractor Doula where she holds an Attachment", func(t *testing.T) {
		e := newEnvAs(t, []fixture.StaffOption{fixture.Doula(), fixture.Contractor()}, fixture.Attached())
		e.draft(e.visit(visitDay, 45))
	})
}

func TestEveryNewTableIsHiddenFromAnotherPractice(t *testing.T) {
	e := newEnv(t)
	e.draft(e.visit(visitDay, 45))
	other := fixture.Practice(t, e.DB)

	for _, table := range []string{"claims", "claim_versions", "claim_visits", "claim_lines", "visit_billing_claims"} {
		t.Run(table, func(t *testing.T) {
			if n := testdb.Scalar[int](t, e.DB.App, `SELECT count(*) FROM `+table); n != 0 {
				t.Fatalf("rows with no session variable = %d, want 0", n)
			}
			t.Run("another Practice", func(t *testing.T) {
				tx := e.DB.BeginAs(t, testdb.Practice(other.ID))
				if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM `+table); n != 0 {
					t.Fatalf("another Practice reads %d rows", n)
				}
			})
			t.Run("this Practice", func(t *testing.T) {
				tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
				if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM `+table); n == 0 {
					t.Fatal("the owning Practice reads nothing")
				}
			})
		})
	}
}

func TestCheck_IsTheReusableReadTheSendCalls(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))

	ctx := clock.Into(t.Context(), func() time.Time { return today })
	got, err := claim.Check(ctx, tx, e.Practice.ID, v.ClaimID)
	if err != nil || len(got.Problems) != 0 || len(got.Lines) != 1 || got.EnrollmentPending {
		t.Fatalf("Check = %+v, %v", got, err)
	}
	if _, err := claim.Check(ctx, tx, e.Practice.ID, "00000000-0000-0000-0000-000000000000"); err == nil {
		t.Fatal("a Claim nobody has should not check")
	}
}

func TestDraft_APayerThatIsNotAProgramIsNamed(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	e.Exec(`UPDATE claim_lines SET payer_id = 'superbill-default' WHERE version_id = $1`, v.VersionID)

	if got := codes(e.read(v.ClaimID)); !slices.Contains(got, claim.CodePayerUnsupported) {
		t.Fatalf("problems = %v", got)
	}
}

func TestRead_AClaimOnAnotherEngagementIsNotFound(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45))
	other := e.AnotherEngagement()

	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/engagements/"+other.ID+"/claims/"+v.ClaimID), http.StatusNotFound, e.SignedIn)
}
