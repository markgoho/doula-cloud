package superbill_test

import (
	"encoding/json/v2"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	procedureVisit       = "T1032"
	procedureBirth       = "T1033"
	birthDay             = "2027-03-10"
	firstDay             = "2027-03-01"
	diagnosisInstruction = "Z32.2"
	diagnosisPostpartum  = "Z39.2"
	kindBirth            = "birth"
	todayDay             = "2027-03-20"
	staffActor           = "staff"
)

// today is the instant every Scene here runs at: noon Eastern on 2027-03-20.
var today = time.Date(2027, 3, 20, 16, 0, 0, 0, time.UTC)

// twoAM is 2am Eastern on the same day, in the middle of an overnight Visit.
var twoAM = time.Date(2027, 3, 20, 6, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	return newEnvAs(t, []fixture.StaffOption{fixture.Owner()}, opts...)
}

func newEnvAs(t *testing.T, staff []fixture.StaffOption, opts ...fixture.SceneOption) *env {
	t.Helper()
	all := append([]fixture.SceneOption{fixture.SignedInAs(staff...), fixture.WithEngagement(), fixture.At(today)}, opts...)
	return &env{fixture.NewScene(t, fixture.Routes(superbill.Mount), all...)}
}

func (e *env) base() string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/superbills")
}

func (e *env) endPregnancyOn(day string) {
	e.T.Helper()
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = $1 WHERE id = $2`, day, e.Engagement.ID)
}

func (e *env) visitAt(at time.Time) string {
	e.T.Helper()
	return e.visitWith(e.Staff.ID, at)
}

func (e *env) visitWith(staffID string, at time.Time) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3) RETURNING id`, e.Engagement.ID, staffID, at)
}

func (e *env) prenatalAndBirthVisits() (prenatal, birth string) {
	e.T.Helper()
	e.endPregnancyOn(birthDay)
	return e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC)), e.visitAt(time.Date(2027, 3, 10, 18, 0, 0, 0, time.UTC))
}

func (e *env) visitUntil(start, end time.Time) string {
	e.T.Helper()
	id := e.visitAt(start)
	e.Exec(`UPDATE visits SET scheduled_end_at = $2 WHERE id = $1`, id, end)
	return id
}

func wantNotOver(t *testing.T, body []byte, key string) {
	t.Helper()
	var refusal struct {
		Message string            `json:"message"`
		Details map[string]string `json:"details"`
	}
	if err := json.Unmarshal(body, &refusal); err != nil {
		t.Fatal(err)
	}
	want := "This Visit is not over yet. Remove this line or, if the Visit has ended, add how long it lasted under Visits"
	if refusal.Message != superbill.MsgVisitNotOver || len(refusal.Details) != 1 || refusal.Details[key] != want {
		t.Fatalf("refusal = %+v, want %q at %s", refusal, want, key)
	}
}

func (e *env) undatedVisit() {
	e.T.Helper()
	e.Exec(`INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2)`, e.Engagement.ID, e.Staff.ID)
}

func (e *env) startDraft() superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, "POST", e.base(), 201, e.SignedIn)
}

func (e *env) linesURL(id string) string { return e.base() + "/" + id + "/lines" }

func (e *env) replace(id string, lines ...superbill.LineRequest) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, "PUT", e.linesURL(id), 200, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: lines}))
}

func (e *env) activityCount(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = $1 AND subject_id = $2 AND diff ? 'superbillId'`, action, e.Engagement.ID)
}

// goodLine is a line that breaks no rule.
func goodLine() superbill.LineRequest {
	return superbill.LineRequest{
		ServiceDate: firstDay, ServiceType: superbill.Prenatal, ProcedureCode: procedureVisit,
		PlaceOfService: "12", DiagnosisCode: diagnosisInstruction, ChargeCents: 5000,
	}
}

// paidEngagement gives the Engagement a signed Contract and an Invoice, then
// returns the Invoice id.
func (e *env) invoice() string {
	e.T.Helper()
	e.Exec(`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		 VALUES ($1, 'signed', 'Test prose', 100000, now(), now()) ON CONFLICT DO NOTHING`, e.Engagement.ID)
	contractID := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id FROM contracts WHERE engagement_id = $1`, e.Engagement.ID)
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
		 VALUES ($1, $2, 'paid', 100000, 'usd', 'INV-TEST', now(), now(), 'by_hand') RETURNING id`, e.Practice.ID, contractID)
}

func (e *env) payment(invoiceID, kind string, cents int64, target *string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, method, reason)
		 VALUES ($1, $2, $5, $3::payment_kind, $4,
		         CASE WHEN $3 = 'manual' THEN 'cash'::payment_method END, CASE WHEN $3 = 'reversal' THEN 'entered in error' END)
		 RETURNING id`, invoiceID, cents, kind, target, today)
}
