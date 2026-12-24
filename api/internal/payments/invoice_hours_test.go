package payments_test

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	daytimeCents   = 4500
	overnightCents = 5500
)

var hoursNow = time.Date(2026, 12, 20, 17, 0, 0, 0, time.UTC)

// hoursEnv is a Practice in New York billing by hand, and a postpartum
// Engagement whose signed Contract holds minutes of daytime care and
// overnightMinutes of overnight.
func hoursEnv(t *testing.T, minutes, overnightMinutes int64, opts ...envOption) (e *env, engagementID, contractID string) {
	t.Helper()
	e = newEnv(t, append([]envOption{atInstant(hoursNow), withBillingMode(payments.BillingModeByHand)}, opts...)...)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	engagementID = fixture.Engagement(t, e.DB, e.Practice, fixture.Kind(fixture.KindPostpartum), fixture.Status("active")).ID
	return e, engagementID, testdb.SeedSignedHours(t, e.DB, engagementID, minutes, overnightMinutes, daytimeCents, overnightCents)
}

// worked inserts a Visit; the empty string and 0 leave a value out.
func (e *env) worked(engagementID, scheduledAt string, minutes int) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, duration_minutes, created_at)
		 VALUES ($1, $2, NULLIF($3, '')::timestamptz, NULLIF($4, 0), '2026-12-01T12:00:00Z') RETURNING id`,
		engagementID, e.Staff.ID, scheduledAt, minutes)
}

func (e *env) corrected(visitID string, minutes int) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET duration_minutes = $2 WHERE id = $1`, visitID, minutes)
}

func (e *env) fill(engagementID string, days payments.HoursDays) payments.InvoiceHoursResponse {
	e.T.Helper()
	return reqtest.Expect[payments.InvoiceHoursResponse](e.T, http.MethodPost, e.PracticeURL(invoicesPath(engagementID)+"/hours"), http.StatusOK,
		e.SignedIn, reqtest.JSON(days))
}

func fromHours(fill payments.InvoiceHoursResponse, days payments.HoursDays) payments.CreateInvoiceRequest {
	req := payments.InvoiceHoursRequest{HoursDays: days, Visits: []payments.CoveredVisit{}}
	for _, v := range fill.Visits {
		req.Visits = append(req.Visits, v.CoveredVisit)
	}
	return payments.CreateInvoiceRequest{Hours: &req}
}

func (e *env) raiseHoursFor(engagementID string, days payments.HoursDays) payments.InvoiceView {
	e.T.Helper()
	return reqtest.Expect[payments.InvoiceView](e.T, http.MethodPost, e.PracticeURL(invoicesPath(engagementID)), http.StatusCreated,
		e.SignedIn, reqtest.JSON(fromHours(e.fill(engagementID, days), days)))
}

func (e *env) raiseHours(engagementID string) payments.InvoiceView {
	e.T.Helper()
	return e.raiseHoursFor(engagementID, payments.HoursDays{})
}

func (e *env) requireHours(engagementID string, want int64, visits ...payments.CoveredVisit) payments.InvoiceHoursResponse {
	e.T.Helper()
	got := e.fill(engagementID, payments.HoursDays{})
	var covered []payments.CoveredVisit
	for _, v := range got.Visits {
		covered = append(covered, v.CoveredVisit)
	}
	if !slices.Equal(covered, visits) || got.HoursCents == nil || *got.HoursCents != want {
		e.T.Fatalf("hours to bill = %+v, want %+v at %d", got, visits, want)
	}
	return got
}

func daytime(visitID string, minutes int64) payments.CoveredVisit {
	return payments.CoveredVisit{VisitID: visitID, Kind: carehours.Daytime, Minutes: minutes}
}

func overnight(visitID string, minutes int64) payments.CoveredVisit {
	return payments.CoveredVisit{VisitID: visitID, Kind: carehours.Overnight, Minutes: minutes}
}

func TestPostInvoiceHandler_FillsInFromEveryHourNotYetBilled(t *testing.T) {
	e, engagementID, contractID := hoursEnv(t, 1440, 960)
	undated := e.worked(engagementID, "", 60)
	night := e.worked(engagementID, "2026-12-12T04:00:00Z", 480)
	day := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	missing := e.worked(engagementID, "2026-12-14T15:00:00Z", 0)
	e.worked(engagementID, "2026-12-22T15:00:00Z", 0)

	fill := e.requireHours(engagementID, 66500, daytime(undated, 60), daytime(day, 240), overnight(night, 480))

	if len(fill.Missing) != 1 || fill.Missing[0].VisitID != missing || fill.Missing[0].Day != "2026-12-14" {
		t.Errorf("missing = %+v, want the given Visit with no length", fill.Missing)
	}
	if fill.Visits[0].Day != nil || *fill.Visits[2].Day != "2026-12-11" || fill.Visits[2].DoulaName == "" {
		t.Errorf("visits = %+v, want each day in the Practice's zone and the Doula's name", fill.Visits)
	}
	if len(fill.Totals) != 2 || fill.Totals[0].Minutes != 300 || *fill.Totals[0].AmountCents != 22500 || fill.Totals[1].Minutes != 480 || *fill.Totals[1].AmountCents != 44000 {
		t.Errorf("totals = %+v", fill.Totals)
	}
	if *fill.AmountCents != 66500 || *fill.UnbilledCents != 196000 {
		t.Errorf("amount %d of %d left, want 66500 of 196000", *fill.AmountCents, *fill.UnbilledCents)
	}

	raised := e.raiseHours(engagementID)

	if raised.AmountCents != 66500 || raised.HoursCents == nil || *raised.HoursCents != 66500 || len(raised.Visits) != 3 {
		t.Errorf("raised = %+v", raised)
	}
	list := e.listInvoices(engagementID)
	if !list.SoldByTheHour || len(list.Items) != 1 || !slices.EqualFunc(list.Items[0].Visits, raised.Visits, sameVisit) || *list.Items[0].HoursCents != 66500 {
		t.Errorf("list = %+v, want the Visits the Invoice covers", list)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = 'invoice_raised' AND subject_id = $1`, engagementID)
	for _, want := range []string{undated, night, day, `"hoursCents": 66500`, `"day": "2026-12-11"`, `"kind": "overnight"`} {
		if !strings.Contains(diff, want) {
			t.Errorf("activity diff = %s, want it to hold %s", diff, want)
		}
	}
	if left := testdb.Scalar[int64](t, e.DB.Admin, `SELECT amount_cents - 66500 FROM contracts WHERE id = $1`, contractID); list.ContractBilling.UnbilledCents != left {
		t.Errorf("left to bill = %d, want %d", list.ContractBilling.UnbilledCents, left)
	}
	e.requireHours(engagementID, 0)
	refused := e.postRefused(invoicesPath(engagementID), http.StatusConflict, reqtest.JSON(fromHours(e.fill(engagementID, payments.HoursDays{}), payments.HoursDays{})))
	if refused.Message != "There are no hours to bill for these dates." {
		t.Errorf("refusal = %+v", refused)
	}
}

func sameVisit(a, b payments.InvoiceVisit) bool {
	return a.CoveredVisit == b.CoveredVisit && a.DoulaName == b.DoulaName && (a.Day == nil) == (b.Day == nil) && (a.Day == nil || *a.Day == *b.Day)
}

func TestPostInvoiceHandler_FillsInFromTheDaysPicked(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 1440, 0)
	e.worked(engagementID, "", 60)
	e.worked(engagementID, "2026-12-09T15:00:00Z", 60)
	first := e.worked(engagementID, "2026-12-10T05:00:00Z", 60)
	last := e.worked(engagementID, "2026-12-13T04:59:00Z", 60)
	e.worked(engagementID, "2026-12-13T05:00:00Z", 60)
	days := payments.HoursDays{From: new("2026-12-10"), To: new("2026-12-12")}

	raised := e.raiseHoursFor(engagementID, days)

	if len(raised.Visits) != 2 || raised.Visits[0].VisitID != first || raised.Visits[1].VisitID != last {
		t.Errorf("covered = %+v, want the two Visits on the days picked, both ends included", raised.Visits)
	}
	if got := e.fill(engagementID, payments.HoursDays{From: new("2026-12-13")}); len(got.Visits) != 1 {
		t.Errorf("from the 13th on = %+v, want one Visit", got.Visits)
	}
	if got := e.fill(engagementID, payments.HoursDays{}); len(got.Visits) != 3 {
		t.Errorf("not yet billed = %+v, want the three left", got.Visits)
	}
}

func TestInvoiceHours_RefusesDaysItCannotRead(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 1440, 0)
	for name, tc := range map[string]struct {
		days  payments.HoursDays
		field string
	}{
		"no such first day": {payments.HoursDays{From: new("2026-02-30")}, "from"},
		"no such last day":  {payments.HoursDays{To: new("soon")}, "to"},
		"backwards":         {payments.HoursDays{From: new("2026-12-10"), To: new("2026-12-09")}, "to"},
	} {
		t.Run(name, func(t *testing.T) {
			for path, body := range map[string]any{
				"/hours": tc.days,
				"":       payments.CreateInvoiceRequest{Hours: &payments.InvoiceHoursRequest{HoursDays: tc.days}},
			} {
				if got := e.postRefused(invoicesPath(engagementID)+path, http.StatusBadRequest, reqtest.JSON(body)); got.Details[tc.field] == "" {
					t.Errorf("%q refusal = %+v, want it on %s", path, got, tc.field)
				}
			}
		})
	}
	e.expect(http.MethodPost, invoicesPath(engagementID)+"/hours", http.StatusBadRequest, reqtest.RawJSON([]byte("{")))
	e.requireNothingRaised()
}

func TestInvoiceHours_BillInPartsWhatTheyBillAtOnce(t *testing.T) {
	e := newEnv(t, atInstant(hoursNow), withBillingMode(payments.BillingModeByHand))
	engagementID := fixture.Engagement(t, e.DB, e.Practice, fixture.Kind(fixture.KindPostpartum), fixture.Status("active")).ID
	testdb.SeedSignedHours(t, e.DB, engagementID, 600, nil, 3335, nil)
	var billed int64
	for _, at := range []string{"2026-12-10T15:00:00Z", "2026-12-11T15:00:00Z", "2026-12-12T15:00:00Z"} {
		e.worked(engagementID, at, 50)
		raised := e.raiseHours(engagementID)
		if raised.Visits[0].Kind != carehours.AnyTime {
			t.Errorf("kind = %s, want any on a Contract with one rate", raised.Visits[0].Kind)
		}
		billed += raised.AmountCents
	}

	if want := carehours.Price(150, 3335); billed != want {
		t.Errorf("three Invoices came to %d, want %d, the price of all their minutes", billed, want)
	}
}

func TestInvoiceHours_NeverPassWhatIsLeftToBill(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 600, 0)
	upfront := e.raiseFor(engagementID, 40000)
	visit := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)

	fill := e.requireHours(engagementID, 18000, daytime(visit, 240))
	if *fill.AmountCents != 5000 || *fill.UnbilledCents != 5000 {
		t.Errorf("amount %d of %d left, want it held to 5000", *fill.AmountCents, *fill.UnbilledCents)
	}
	over := fromHours(fill, payments.HoursDays{})
	over.AmountCents = new(int64(18000))
	if got := e.postRefused(invoicesPath(engagementID), http.StatusBadRequest, reqtest.JSON(over)); got.Details["amountCents"] == "" {
		t.Errorf("refusal = %+v, want it on the amount", got)
	}

	raised := e.raiseHours(engagementID)

	if raised.AmountCents != 5000 || *raised.HoursCents != 18000 {
		t.Errorf("raised %d for hours worth %d, want 5000 for 18000", raised.AmountCents, *raised.HoursCents)
	}
	e.requireHours(engagementID, 0)

	e.setInvoiceStatus(upfront.ID, invoiceStatusVoid)
	e.requireHours(engagementID, 0)
	e.setInvoiceStatus(raised.ID, invoiceStatusVoid)
	e.requireHours(engagementID, 18000, daytime(visit, 240))
}

func TestInvoiceHours_CountAsBilledWhateverTheAmount(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 600, 0)
	e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	req := fromHours(e.fill(engagementID, payments.HoursDays{}), payments.HoursDays{})
	req.AmountCents = new(int64(10000))

	raised := reqtest.Expect[payments.InvoiceView](t, http.MethodPost, e.PracticeURL(invoicesPath(engagementID)), http.StatusCreated, e.SignedIn, reqtest.JSON(req))

	if raised.AmountCents != 10000 || *raised.HoursCents != 18000 {
		t.Errorf("raised %d for hours worth %d, want 10000 for 18000", raised.AmountCents, *raised.HoursCents)
	}
	e.requireHours(engagementID, 0)
	for _, status := range []string{invoiceStatusUncollectible, invoiceStatusPaid} {
		e.Exec(`UPDATE invoices SET status = $2::invoice_status, paid_at = CASE WHEN $2 = 'paid' THEN now() END WHERE id = $1`, raised.ID, status)
		e.requireHours(engagementID, 0)
	}
}

func TestInvoiceHours_AVisitCorrectedAfterItWasBilled(t *testing.T) {
	setup := func(t *testing.T) (e *env, engagementID, visit string) {
		t.Helper()
		e, engagementID, _ = hoursEnv(t, 1440, 960)
		visit = e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
		e.raiseHours(engagementID)
		return e, engagementID, visit
	}

	t.Run("longer bills the rest", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		e.corrected(visit, 300)
		e.requireHours(engagementID, 4500, daytime(visit, 60))
		if raised := e.raiseHours(engagementID); raised.AmountCents != 4500 {
			t.Errorf("raised %d, want 4500", raised.AmountCents)
		}
		e.requireHours(engagementID, 0)
	})

	t.Run("shorter comes off the next", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		e.corrected(visit, 180)
		e.requireHours(engagementID, -4500, daytime(visit, -60))
		if got := *e.fill(engagementID, payments.HoursDays{}).AmountCents; got != 0 {
			t.Errorf("amount = %d, want nothing to bill", got)
		}
		e.postRefused(invoicesPath(engagementID), http.StatusConflict, reqtest.JSON(fromHours(e.fill(engagementID, payments.HoursDays{}), payments.HoursDays{})))

		next := e.worked(engagementID, "2026-12-11T15:00:00Z", 120)
		e.requireHours(engagementID, 4500, daytime(visit, -60), daytime(next, 120))
		raised := e.raiseHours(engagementID)
		e.requireHours(engagementID, 0)

		e.setInvoiceStatus(raised.ID, invoiceStatusVoid)
		e.requireHours(engagementID, 4500, daytime(visit, -60), daytime(next, 120))
	})

	t.Run("an earlier Invoice voided after the correction", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		first := e.listInvoices(engagementID).Items[0].ID
		e.corrected(visit, 180)
		next := e.worked(engagementID, "2026-12-11T15:00:00Z", 120)
		e.raiseHours(engagementID)

		e.setInvoiceStatus(first, invoiceStatusVoid)

		e.requireHours(engagementID, 18000, daytime(visit, 240))
		e.raiseHours(engagementID)
		standing := testdb.Scalar[int64](t, e.DB.Admin,
			`SELECT sum(amount_cents)::bigint FROM invoices WHERE status <> 'void'`)
		if standing != carehours.Price(180+120, daytimeCents) {
			t.Errorf("standing Invoices come to %d, want the price of the %s and %s minutes worked", standing, visit, next)
		}
	})

	t.Run("a credit left alone by a void keeps its price", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		first := e.listInvoices(engagementID).Items[0].ID
		e.corrected(visit, 1)
		night := e.worked(engagementID, "2026-12-12T04:00:00Z", 480)
		e.requireHours(engagementID, 44000-17925, daytime(visit, -239), overnight(night, 480))
		e.raiseHours(engagementID)
		e.setInvoiceStatus(first, invoiceStatusVoid)

		e.requireHours(engagementID, 18000, daytime(visit, 240))
	})

	t.Run("counted as the other kind", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		e.Exec(`UPDATE visits SET recorded_overnight = true WHERE id = $1`, visit)
		e.requireHours(engagementID, 4000, daytime(visit, -240), overnight(visit, 240))
		e.raiseHours(engagementID)
		e.requireHours(engagementID, 0)
	})

	for name, change := range map[string]string{
		"its time moved to a day still to come": `UPDATE visits SET started_at = '2027-01-10T15:00:00Z' WHERE id = $1`,
		"its day and its length both taken off": `UPDATE visits SET started_at = NULL, scheduled_at = NULL, duration_minutes = NULL WHERE id = $1`,
		"the care now a birth, the Visit prenatal": `WITH typed AS (UPDATE visits SET recorded_type = 'prenatal' WHERE id = $1 RETURNING engagement_id)
			UPDATE engagements SET kind = 'birth' WHERE id = (SELECT engagement_id FROM typed)`,
	} {
		t.Run(name+" takes it all back", func(t *testing.T) {
			e, engagementID, visit := setup(t)
			e.Exec(change, visit)
			e.requireHours(engagementID, -18000, daytime(visit, -240))

			next := e.worked(engagementID, "2026-12-11T15:00:00Z", 300)
			e.Exec(`UPDATE visits SET recorded_type = 'postpartum' WHERE id = $1`, next)
			e.requireHours(engagementID, 4500, daytime(visit, -240), daytime(next, 300))
			if got := e.fill(engagementID, payments.HoursDays{From: new("2026-12-11"), To: new("2026-12-11")}); len(got.Visits) != 1 {
				t.Errorf("on the 11th = %+v, want only the Visit of that day", got.Visits)
			}
			e.raiseHours(engagementID)
			e.requireHours(engagementID, 0)
		})
	}

	t.Run("a Visit that counts again is billed again", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		e.Exec(`UPDATE visits SET started_at = '2027-01-10T15:00:00Z' WHERE id = $1`, visit)
		e.worked(engagementID, "2026-12-11T15:00:00Z", 300)
		e.raiseHours(engagementID)

		e.Exec(`UPDATE visits SET started_at = '2026-12-10T15:00:00Z' WHERE id = $1`, visit)

		e.requireHours(engagementID, 18000, daytime(visit, 240))
	})

	t.Run("its length taken off waits for one", func(t *testing.T) {
		e, engagementID, visit := setup(t)
		e.Exec(`UPDATE visits SET duration_minutes = NULL WHERE id = $1`, visit)
		if got := e.requireHours(engagementID, 0); len(got.Missing) != 1 {
			t.Errorf("missing = %+v, want the Visit", got.Missing)
		}
	})
}

func TestInvoiceHours_OverWhatTheContractHoldsAreNotBilled(t *testing.T) {
	e, engagementID, contractID := hoursEnv(t, 300, 0)
	first := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	second := e.worked(engagementID, "2026-12-11T15:00:00Z", 240)
	third := e.worked(engagementID, "2026-12-12T15:00:00Z", 60)

	fill := e.requireHours(engagementID, 22500, daytime(first, 240), daytime(second, 60))
	if fill.Totals[0].OverMinutes != 240 {
		t.Errorf("totals = %+v, want 240 minutes over", fill.Totals)
	}
	e.raiseHours(engagementID)
	if got := e.requireHours(engagementID, 0); len(got.Totals) != 1 || got.Totals[0].OverMinutes != 240 {
		t.Errorf("totals = %+v, want the hours over still said", got.Totals)
	}

	e.Exec(`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, overnight_minutes, hourly_cents, overnight_hourly_cents,
	            amount_cents, contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
	        VALUES ($1, $2, $3, 600, 0, 4500, 5500, 45000, 22500, 67500, $4, now())`, e.Practice.ID, engagementID, contractID, e.Staff.ID)
	e.Exec(`UPDATE contract_added_hours SET state = 'agreed', signed_at = now(), signer_full_name = 'A Client', signer_attestation = true, signed_pdf_object_path = 'contracts/x'`)
	e.Exec(`UPDATE contracts SET amount_cents = 67500, added_cents = 45000 WHERE id = $1`, contractID)

	e.requireHours(engagementID, 18000, daytime(second, 180), daytime(third, 60))
}

func TestInvoiceHours_BilledOnAContractSinceVoidedStayBilled(t *testing.T) {
	e, engagementID, contractID := hoursEnv(t, 600, 0)
	visit := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	shortened := e.worked(engagementID, "2026-12-11T15:00:00Z", 120)
	e.raiseHours(engagementID)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now(), created_at = now() - interval '1 day' WHERE id = $1`, contractID)
	testdb.SeedSignedHours(t, e.DB, engagementID, 600, nil, 6000, nil)

	e.requireHours(engagementID, 0)
	e.corrected(visit, 300)
	e.corrected(shortened, 60)
	e.requireHours(engagementID, 6000, payments.CoveredVisit{VisitID: visit, Kind: carehours.AnyTime, Minutes: 60})
	e.raiseHours(engagementID)
	if items := e.listInvoices(engagementID).Items; len(items) != 2 || len(items[0].Visits)+len(items[1].Visits) != 3 {
		t.Errorf("invoices = %+v, want both Contracts' with their Visits", items)
	}
}

func TestInvoiceHours_OnlyAContractSoldByTheHourOffersThem(t *testing.T) {
	const refusal = "This Contract is not sold by the hour, so an Invoice cannot fill in from hours worked."
	e := newEnv(t, atInstant(hoursNow), withBillingMode(payments.BillingModeByHand))
	none := fixture.Engagement(t, e.DB, e.Practice).ID
	flat, _ := e.signedContract(fixture.Kind(fixture.KindPostpartum))
	included := fixture.Engagement(t, e.DB, e.Practice, fixture.Kind(fixture.KindBirth)).ID
	testdb.SeedSignedHours(t, e.DB, included, 720, nil, nil, nil)
	ended := fixture.Engagement(t, e.DB, e.Practice, fixture.Kind(fixture.KindPostpartum)).ID
	contractID := testdb.SeedSignedHours(t, e.DB, ended, 720, nil, daytimeCents, nil)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE id = $1`, contractID)

	for name, engagementID := range map[string]string{"no Contract": none, "one price": flat, "hours with a birth": included, "voided": ended} {
		t.Run(name, func(t *testing.T) {
			if got := e.postRefused(invoicesPath(engagementID)+"/hours", http.StatusConflict, reqtest.JSON(payments.HoursDays{})); got.Message != refusal {
				t.Errorf("refusal = %q, want %q", got.Message, refusal)
			}
			if e.listInvoices(engagementID).SoldByTheHour {
				t.Error("soldByTheHour = true, want false")
			}
		})
	}
	if got := e.postRefused(invoicesPath(flat), http.StatusConflict, reqtest.JSON(payments.CreateInvoiceRequest{Hours: &payments.InvoiceHoursRequest{}})); got.Message != refusal {
		t.Errorf("raise refusal = %q, want %q", got.Message, refusal)
	}
	e.requireNothingRaised()
}

func TestInvoiceHours_RefusedWhenTheyAreNotTheOnesOnTheScreen(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 600, 0)
	visit := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	onScreen := fromHours(e.fill(engagementID, payments.HoursDays{}), payments.HoursDays{})
	e.corrected(visit, 180)

	if got := e.postRefused(invoicesPath(engagementID), http.StatusConflict, reqtest.JSON(onScreen)); got.Code != apierr.CodeHoursChanged {
		t.Errorf("refusal = %+v, want %s", got, apierr.CodeHoursChanged)
	}
	e.requireNothingRaised()
}

func TestInvoiceHours_TwoRaisedAtOnceBillAnHourOnce(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 600, 0)
	e.worked(engagementID, "2026-12-10T15:00:00Z", 60)
	request := fromHours(e.fill(engagementID, payments.HoursDays{}), payments.HoursDays{})

	statuses := e.raceRaises(4, func(int) (string, any) { return invoicesPath(engagementID), request })

	slices.Sort(statuses)
	if !slices.Equal(statuses, []int{http.StatusCreated, http.StatusConflict, http.StatusConflict, http.StatusConflict}) {
		t.Errorf("statuses = %v, want one 201", statuses)
	}
	if got := testdb.Scalar[int64](t, e.DB.Admin, `SELECT sum(minutes)::bigint FROM invoice_visit_hours`); got != 60 {
		t.Errorf("minutes billed = %d, want 60", got)
	}
}

func TestInvoiceHours_AContractorRaisesThemAndReadsNoMoney(t *testing.T) {
	e, engagementID, _ := hoursEnv(t, 600, 0, signedInAs(fixture.Doula(), fixture.Contractor()))
	visit := e.worked(engagementID, "2026-12-10T15:00:00Z", 240)
	e.expect(http.MethodPost, invoicesPath(engagementID)+"/hours", http.StatusNotFound, reqtest.JSON(payments.HoursDays{}))
	testdb.SeedGrantedAttachment(t, e.DB, engagementID, e.Staff.ID)

	fill := e.fill(engagementID, payments.HoursDays{})
	if len(fill.Visits) != 1 || fill.HoursCents != nil || fill.AmountCents != nil || fill.UnbilledCents != nil || fill.Totals[0].AmountCents != nil {
		t.Errorf("fill = %+v, want the hours and no money", fill)
	}
	reqtest.Expect[payments.RaisedInvoice](t, http.MethodPost, e.PracticeURL(invoicesPath(engagementID)), http.StatusCreated,
		e.SignedIn, reqtest.JSON(fromHours(fill, payments.HoursDays{})))

	body := string(reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL(invoicesPath(engagementID)), http.StatusOK, e.SignedIn))
	if !strings.Contains(body, visit) || !strings.Contains(body, `"soldByTheHour":true`) || strings.Contains(strings.ToLower(body), "cents") {
		t.Errorf("list = %s, want the Visit and no money", body)
	}
}

func TestInvoiceVisitHours_TheDatabaseRefusesWhatWouldBillTwice(t *testing.T) {
	e, engagementID, contractID := hoursEnv(t, 600, 0)
	visit := e.worked(engagementID, "2026-12-10T15:00:00Z", 60)
	unmeasured := e.worked(engagementID, "2026-12-11T15:00:00Z", 0)
	other := fixture.Engagement(t, e.DB, e.Practice, fixture.Kind(fixture.KindPostpartum)).ID
	elsewhere := e.worked(other, "2026-12-10T15:00:00Z", 60)
	e.raiseHours(engagementID)
	ordinary := e.raiseFor(engagementID, 100).ID
	filled := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, hours_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 100, 100, 'INV-X', now(), 'by_hand') RETURNING id`, e.Practice.ID, contractID)

	const bill = `INSERT INTO invoice_visit_hours (invoice_id, visit_id, practice_id, kind, minutes) VALUES ($1, $2, $3, $4::hours_kind, $5)`
	for name, args := range map[string][]any{
		"an hour already billed":           {filled, visit, e.Practice.ID, string(carehours.Daytime), 1},
		"a Visit with no length":           {filled, unmeasured, e.Practice.ID, string(carehours.Daytime), 1},
		"a Visit of another Engagement":    {filled, elsewhere, e.Practice.ID, string(carehours.Daytime), 1},
		"a kind the Contract does not use": {filled, visit, e.Practice.ID, "any", -1},
		"an Invoice not filled in":         {ordinary, visit, e.Practice.ID, string(carehours.Daytime), -1},
		"no minutes":                       {filled, visit, e.Practice.ID, string(carehours.Daytime), 0},
	} {
		if _, err := e.DB.Admin.ExecContext(context.Background(), bill, args...); err == nil {
			t.Errorf("%s was stored", name)
		}
	}
	e.Exec(bill, filled, visit, e.Practice.ID, string(carehours.Daytime), -1)
	for _, change := range []string{`UPDATE invoice_visit_hours SET minutes = 1`, `DELETE FROM invoice_visit_hours`} {
		if _, err := e.DB.App.ExecContext(context.Background(), change); err == nil {
			t.Errorf("app_runtime may run %q, want what an Invoice covers never changed", change)
		}
	}
}

// TestNoClientAtStripe_AnInvoiceFilledInFromHours is the privacy line of
// docs/research/stripe-invoice-line-item-phi-risk.md for #4285: a Visit's
// day, kind and hours reach neither Stripe, nor the Client's Invoice, nor the
// Client's email.
func TestNoClientAtStripe_AnInvoiceFilledInFromHours(t *testing.T) {
	w := newWalkPaths(t, payments.BillingModeStripe)
	e := w.e
	e.Exec(`UPDATE engagements SET kind = 'postpartum' WHERE id = $1`, w.engagementID)
	e.Exec(`UPDATE contracts SET postpartum_minutes = 6000, overnight_minutes = 0, hourly_cents = 4500, overnight_hourly_cents = 5500, amount_cents = 450000 WHERE engagement_id = $1`, w.engagementID)
	yesterday := time.Now().Add(-48 * time.Hour).UTC()
	visit := e.worked(w.engagementID, yesterday.Format(time.RFC3339), 437)
	e.Exec(`UPDATE visits SET recorded_overnight = false WHERE id = $1`, visit)

	invoice := e.raiseHours(w.engagementID)
	w.openPayScreen(t, invoice.ID)
	w.openPayScreen(t, invoice.ID)
	w.post(t, invoiceActionPath(invoice.ID, "void"))

	secrets := []string{visit, *invoice.Visits[0].Day, yesterday.Format("Jan 2"), string(carehours.Daytime), "overnight", "hour", "visit", "postpartum", "minutes"}
	// The minutes and the hours they make: short enough to sit inside an id or a
	// timestamp by chance, so they are looked for with those taken out.
	numbers := []string{"437", "7.28"}
	calls := w.fake.CallLog()
	if !slices.Contains(calledMethods(calls), methodCreatePaymentIntent) {
		t.Fatal("no PaymentIntent was made, so the walk proved nothing")
	}
	w.requireNoClientAtStripe(t)
	if problems := append(stripeNamesNoClient(calls, secrets...), stripeNamesNoClient(withoutIDsOrTimes(calls), numbers...)...); len(problems) > 0 {
		t.Errorf("hours are at Stripe:\n%s", strings.Join(problems, "\n"))
	}

	seen := string(reqtest.ExpectBody(t, http.MethodGet, w.portalURL+clientInvoicesPath(w.engagementID, "/"+invoice.ID), http.StatusOK, reqtest.Session(w.session)))
	if !strings.Contains(seen, invoice.ID) {
		t.Fatalf("the Client's Invoice = %s", seen)
	}
	for _, secret := range secrets {
		if strings.Contains(strings.ToLower(seen), strings.ToLower(secret)) {
			t.Errorf("the Client's Invoice holds %q: %s", secret, seen)
		}
	}
	for _, number := range numbers {
		if strings.Contains(idsAndTimes.ReplaceAllString(seen, ""), number) {
			t.Errorf("the Client's Invoice holds %q: %s", number, seen)
		}
	}
}

var idsAndTimes = regexp.MustCompile(`(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})`)

// TestIDsAndTimes_LeavesALeakedNumber proves the numbers are still found in
// what an Invoice or a Stripe argument could say, and only there.
func TestIDsAndTimes_LeavesALeakedNumber(t *testing.T) {
	for text, leaks := range map[string]bool{
		`{"minutes":437}`:                      true,
		"437 minutes":                          true,
		`{"hours":7.28}`:                       true,
		"98ab2437-d376-42b0-9a55-674ed89b68a1": false,
		"2026-12-22T10:17:07.437281Z":          false,
		"2026-12-22T10:17:07.28-05:00":         false,
	} {
		rest := idsAndTimes.ReplaceAllString(text, "")
		if got := strings.Contains(rest, "437") || strings.Contains(rest, "7.28"); got != leaks {
			t.Errorf("%q: found = %v, want %v", text, got, leaks)
		}
	}
}

// withoutIDsOrTimes is calls with every argument's ids and timestamps removed.
func withoutIDsOrTimes(calls []payments.FakeCall) []payments.FakeCall {
	scrubbed := make([]payments.FakeCall, len(calls))
	for i, call := range calls {
		scrubbed[i] = payments.FakeCall{Method: call.Method}
		for _, arg := range call.Args {
			scrubbed[i].Args = append(scrubbed[i].Args, idsAndTimes.ReplaceAllString(fmt.Sprintf("%+v", arg), ""))
		}
	}
	return scrubbed
}
