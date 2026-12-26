package visithours_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visithours"
)

const (
	hourly    = 4500
	overnight = 5500
)

var today = time.Date(2026, 12, 20, 17, 0, 0, 0, time.UTC)

type env struct{ *fixture.Scene }

func newEnv(t *testing.T, kind string, opts ...fixture.SceneOption) *env {
	t.Helper()
	mount := fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { visithours.Mount(g) })
	e := &env{fixture.NewScene(t, mount, append([]fixture.SceneOption{
		fixture.At(today), fixture.WithEngagement(fixture.Kind(kind), fixture.Status("active")),
	}, opts...)...)}
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	return e
}

func (e *env) hoursURL() string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/hours")
}

func (e *env) hours(as reqtest.Option) visithours.Response {
	e.T.Helper()
	return reqtest.Expect[visithours.Response](e.T, http.MethodGet, e.hoursURL(), http.StatusOK, as)
}

// visited inserts a Visit by who; the empty string and 0 leave a value out.
func (e *env) visited(who fixture.StaffRecord, scheduledAt, endsAt string, minutes int) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at, duration_minutes, created_at)
		 VALUES ($1, $2, NULLIF($3, '')::timestamptz, NULLIF($4, '')::timestamptz, NULLIF($5, 0), '2026-12-01T12:00:00Z') RETURNING id`,
		e.Engagement.ID, who.ID, scheduledAt, endsAt, minutes)
}

func (e *env) endCare() {
	e.T.Helper()
	e.Exec(`UPDATE engagements SET status = 'completed', birth_outcome = 'unknown', ending_reason = 'care_complete' WHERE id = $1`, e.Engagement.ID)
}

func TestHandler_CountsDaytimeAndOvernightByDoulaAndByVisit(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum, fixture.SignedInAs(fixture.StaffName("Priya Raman")))
	lena := e.Colleague(fixture.StaffName("Lena Vasquez"), fixture.Doula())
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 1440, 480, hourly, overnight)

	day := e.visited(e.Staff, "2026-12-10T15:00:00Z", "", 240)
	night := e.visited(lena, "2026-12-12T04:00:00Z", "", 480)
	undated := e.visited(lena, "", "", 60)
	corrected := e.visited(e.Staff, "2026-12-14T03:00:00Z", "", 600)
	e.Exec(`UPDATE visits SET recorded_overnight = false WHERE id = $1`, corrected)
	missing := e.visited(e.Staff, "2026-12-18T15:00:00Z", "2026-12-18T18:00:00Z", 0)
	e.visited(e.Staff, "", "", 0)
	e.visited(e.Staff, "2026-12-20T16:00:00Z", "2026-12-20T20:00:00Z", 0)
	e.visited(e.Staff, "2026-12-22T15:00:00Z", "", 0)

	got := e.hours(e.SignedIn)

	if want := []carehours.Balance{
		{Kind: carehours.Daytime, BoughtMinutes: 1440, UsedMinutes: 900, LeftMinutes: 540},
		{Kind: carehours.Overnight, BoughtMinutes: 480, UsedMinutes: 480},
	}; !slices.Equal(got.Balances, want) {
		t.Errorf("balances = %+v, want %+v", got.Balances, want)
	}
	if want := []visithours.DoulaHours{
		{StaffID: e.Staff.ID, Name: "Priya Raman", Minutes: 840}, {StaffID: lena.ID, Name: "Lena Vasquez", Minutes: 540},
	}; !slices.Equal(got.Doulas, want) {
		t.Errorf("by Doula = %+v, want %+v", got.Doulas, want)
	}
	var ids []string
	var kinds []carehours.Kind
	for _, v := range got.Visits {
		ids, kinds = append(ids, v.VisitID), append(kinds, v.Kind)
	}
	if !slices.Equal(ids, []string{corrected, night, day, undated}) ||
		!slices.Equal(kinds, []carehours.Kind{carehours.Daytime, carehours.Overnight, carehours.Daytime, carehours.Daytime}) {
		t.Errorf("visits = %v %v", ids, kinds)
	}
	if len(got.Missing) != 1 || got.Missing[0].VisitID != missing || got.Missing[0].PlannedEnd == nil {
		t.Errorf("missing = %+v, want the one given Visit with no length", got.Missing)
	}
	if !got.TellsOvernight || got.Included || got.Ended {
		t.Errorf("response = %+v", got)
	}
}

func TestHandler_OneRateHasOneCountAndGoesOver(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum)
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 600, nil, hourly, nil)
	e.visited(e.Staff, "2026-12-12T04:00:00Z", "", 720)

	got := e.hours(e.SignedIn)

	if want := []carehours.Balance{{Kind: carehours.AnyTime, BoughtMinutes: 600, UsedMinutes: 720, OverMinutes: 120}}; !slices.Equal(got.Balances, want) {
		t.Errorf("balances = %+v, want %+v", got.Balances, want)
	}
}

func TestHandler_AnOvernightNobodyBoughtShowsOnceUsed(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum)
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 600, 0, hourly, overnight)
	if got := e.hours(e.SignedIn).Balances; len(got) != 1 || got[0].Kind != carehours.Daytime {
		t.Fatalf("balances = %+v, want daytime alone", got)
	}

	e.visited(e.Staff, "2026-12-12T04:00:00Z", "", 480)

	if got := e.hours(e.SignedIn).Balances; len(got) != 2 || got[1].OverMinutes != 480 {
		t.Errorf("balances = %+v, want 480 overnight over", got)
	}
}

func TestHandler_OnABirthOnlyPostpartumVisitsUseTheHours(t *testing.T) {
	e := newEnv(t, fixture.KindBirth)
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 720, nil, nil, nil)
	e.visited(e.Staff, "2026-12-01T15:00:00Z", "", 60)
	e.visited(e.Staff, "2026-12-08T15:00:00Z", "", 600)
	after := e.visited(e.Staff, "2026-12-12T15:00:00Z", "", 180)
	e.visited(e.Staff, "2026-12-02T15:00:00Z", "", 0)
	if got := e.hours(e.SignedIn); len(got.Visits) != 0 || len(got.Missing) != 0 {
		t.Fatalf("before the birth, hours = %+v, want none used", got)
	}
	testdb.SeedBirthOutcome(t, e.DB, e.Engagement.ID)
	e.DB.ExecCorrectingOutcome(t, `UPDATE engagements SET pregnancy_ended_on = '2026-12-08' WHERE id = $1`, e.Engagement.ID)

	got := e.hours(e.SignedIn)

	if len(got.Visits) != 1 || got.Visits[0].VisitID != after || got.Balances[0].LeftMinutes != 540 || !got.Included {
		t.Errorf("hours = %+v, want the one postpartum Visit", got)
	}
}

// Hours added to a Contract that held none count from the day they were added:
// an earlier Visit came with the Contract's one price (ADR-0090).
func TestHandler_AddedHoursCountFromTheDayTheyWereAdded(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum)
	contractID := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		 VALUES ($1, 'signed', 'Agreement.', 90000, now(), now()) RETURNING id`, e.Engagement.ID)
	e.Exec(`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, hourly_cents, amount_cents,
		     contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
		 VALUES ($1, $2, $3, 600, 4500, 45000, 90000, 135000, $4, '2026-12-10T17:00:00Z')`, e.Practice.ID, e.Engagement.ID, contractID, e.Staff.ID)
	e.Exec(`UPDATE contract_added_hours SET state = 'agreed', signed_at = now(), signer_full_name = 'Ada Client', signer_attestation = true,
		     signer_ip = '203.0.113.9', signed_pdf_object_path = 'contracts/x'`)
	e.visited(e.Staff, "2026-12-09T15:00:00Z", "", 120)
	counted := e.visited(e.Staff, "2026-12-10T15:00:00Z", "", 180)

	got := e.hours(e.SignedIn)

	if len(got.Visits) != 1 || got.Visits[0].VisitID != counted || got.Balances[0].LeftMinutes != 420 {
		t.Errorf("hours = %+v, want only the Visit of the day they were added", got)
	}
}

func TestHandler_NoSignedHoursIsEmpty(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum)
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 600, nil, hourly, nil)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now()`)
	e.visited(e.Staff, "2026-12-12T15:00:00Z", "", 60)

	if got := e.hours(e.SignedIn); len(got.Balances) != 0 || len(got.Visits) != 0 {
		t.Errorf("hours = %+v, want none", got)
	}
}

func TestWorked_ListsPostpartumVisitsWhereNoContractHoldsHours(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum)
	given := e.visited(e.Staff, "2026-12-10T15:00:00Z", "", 240)
	missing := e.visited(e.Staff, "2026-12-18T15:00:00Z", "", 0)

	got, err := visithours.Worked(t.Context(), e.DB.BeginAs(t, testdb.Practice(e.Practice.ID)), e.Engagement.ID, activity.DepartedStaffName)

	if err != nil {
		t.Fatal(err)
	}
	if len(got.Balances) != 0 || got.TellsOvernight || len(got.Used) != 1 || got.Used[0].ID != given || got.Used[0].Kind != carehours.AnyTime ||
		len(got.Missing) != 1 || got.Missing[0].ID != missing {
		t.Fatalf("worked = %+v, want one Visit with a length, one without, and no balance", got)
	}
}

func TestHandler_ADoulaWhoLeftKeepsTheirHours(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum, fixture.At(time.Time{}))
	gone := e.Colleague(fixture.Doula())
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 600, nil, hourly, nil)
	e.visited(gone, "2026-12-12T15:00:00Z", "", 60)
	e.DeleteLogin(gone)

	if got := e.hours(e.SignedIn).Doulas; len(got) != 1 || got[0].Name != activity.DepartedStaffName {
		t.Errorf("by Doula = %+v, want %q", got, activity.DepartedStaffName)
	}
}

// A money reader sees what the unused hours are worth and what has gone back,
// before care ends (#4756) and after. A contractor sees the hours alone (ADR-0008).
func TestHandler_CareEndedWithHoursUnused(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum, fixture.SignedInAs(fixture.Owner()))
	contractor := e.Colleague(fixture.Contractor())
	employed := e.Colleague(fixture.Doula())
	contractID := testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 1440, 480, hourly, overnight)
	e.visited(e.Staff, "2026-12-10T15:00:00Z", "", 870)
	e.visited(e.Staff, "2026-12-12T04:00:00Z", "", 420)
	invoice := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
		 VALUES ($1, $2, 'paid', 152000, 'usd', 'INV-1', now(), now(), 'by_hand') RETURNING id`, e.Practice.ID, contractID)
	payment := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) VALUES ($1, 152000, now(), 'manual', 'check') RETURNING id`, invoice)
	e.Exec(`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id) VALUES ($1, -20000, now(), 'refund', $2)`, invoice, payment)
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor.ID)
	if got := e.hours(e.SignedIn); got.Ended || got.Money == nil || *got.Money.WorthCents != 42750+5500 {
		t.Fatalf("before care ended, money = %+v, want $482.50 worth", got.Money)
	}
	if got := e.hours(e.As(contractor)); got.Money != nil {
		t.Fatalf("before care ended, a contractor reads %+v", got.Money)
	}

	e.endCare()

	for name, as := range map[string]fixture.Signer{"Owner": e.Staff, "employed": employed} {
		got := e.hours(e.As(as))
		if !got.Ended || got.Money == nil || got.Money.WorthCents == nil || *got.Money.WorthCents != 42750+5500 ||
			got.Money.PaidCents != 152000 || got.Money.RefundedCents != 20000 {
			t.Errorf("%s reads %+v, want $482.50 worth, $1,520 paid and $200 refunded", name, got.Money)
		}
	}
	got := e.hours(e.As(contractor))
	if got.Money != nil || got.Balances[0].LeftMinutes != 570 {
		t.Errorf("a contractor reads %+v, want hours and no money", got)
	}
}

func TestHandler_UnusedIncludedHoursHaveNoWorth(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum, fixture.SignedInAs(fixture.Owner()))
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 60, nil, nil, nil)
	e.endCare()
	if got := e.hours(e.SignedIn).Money; got == nil || got.WorthCents != nil {
		t.Errorf("money = %+v, want no worth", got)
	}

	e.visited(e.Staff, "2026-12-10T15:00:00Z", "", 60)

	if got := e.hours(e.SignedIn).Money; got != nil {
		t.Errorf("money = %+v, want none once every hour is used", got)
	}
}

func TestHandler_RefusesAnEngagementOutOfReach(t *testing.T) {
	e := newEnv(t, fixture.KindPostpartum, fixture.SignedInAs(fixture.Contractor()))
	reqtest.ExpectStatus(t, http.MethodGet, e.hoursURL(), http.StatusNotFound, e.SignedIn)
}
