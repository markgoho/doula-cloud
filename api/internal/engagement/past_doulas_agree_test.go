package engagement_test

import (
	"database/sql"
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const careEnded = "engagement_completed"

// TestPastDoulas_EveryScreenNamesTheSameOnes proves (#4259) that every screen
// naming the Doulas of completed care names each once, in one order, and says
// "a former colleague" for one who left and deleted their login.
func TestPastDoulas_EveryScreenNamesTheSameOnes(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), withEngagement(fixture.Status(fixture.StatusCompleted)),
		fixture.AlsoMounting(func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
			client.Mount(g, ir)
			contracts.Mount(g, ir, app, objectstore.NewMemoryStore(), push.NewFakePusher(), payments.VoidWithContract(stripemode.Same[payments.Client](payments.NewFakeClient())))
			payments.Mount(g, ir, stripemode.Same[payments.Client](payments.NewFakeClient()), tasknudge.NoOpEnqueuer{}, app, stripemode.Same("pk_test"))
		}))
	testdb.NameClient(t, e.DB, e.Engagement.Client.ID, "Quinn", "Bishop")
	contractID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($1, 'signed', 'Prose', 15000, now(), now()) RETURNING id`, e.Engagement.ID)
	e.Exec(`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 15000, 'usd', 'in_past', now(), 'stripe')`, e.Practice.ID, contractID)

	once := e.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman"))
	twice := e.Colleague(fixture.Doula(), fixture.StaffName("Joss Adeyemi"))
	left := e.Colleague(fixture.Doula(), fixture.StaffName("Lena Vasquez"))
	deleted := e.Colleague(fixture.Doula(), fixture.StaffName("Bethany Kroll"))
	seedEndedAttachment(t, e, once.ID, "2026-05-01T12:00:00Z", careEnded)
	seedEndedAttachment(t, e, twice.ID, "2026-04-01T12:00:00Z", careEnded)
	seedEndedAttachment(t, e, twice.ID, "2026-06-01T12:00:00Z", careEnded)
	seedEndedAttachment(t, e, left.ID, "2026-05-02T12:00:00Z", careEnded)
	seedEndedAttachment(t, e, deleted.ID, "2026-05-03T12:00:00Z", careEnded)
	testdb.EndMembership(t, e.DB, e.Practice.ID, left.ID, e.Staff.ID)
	testdb.EndMembership(t, e.DB, e.Practice.ID, deleted.ID, e.Staff.ID)
	testdb.RedactDeletedLogin(t, e.DB, deleted.ID)

	want := []string{twice.Name, once.Name, left.Name, activity.DepartedStaffName}

	for screen, read := range map[string]func() []string{
		"Client search": func() []string {
			found := reqtest.Expect[client.SearchResponse](t, http.MethodPost, e.PracticeURL("/clients/search"), http.StatusOK, e.SignedIn,
				reqtest.JSON(client.SearchRequest{Name: "Bishop"}))
			return found.Matches[0].LatestCare.DoulaNames
		},
		"the Client record": func() []string {
			record := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.PracticeURL("/clients/"+e.Engagement.Client.ID), http.StatusOK, e.SignedIn)
			var names []string
			for _, d := range record.Engagements[0].Doulas {
				names = append(names, d.Name)
			}
			return names
		},
		"the Engagement record": func() []string { return e.detail().PastDoulas },
		"Contracts": func() []string {
			return reqtest.Expect[contracts.ListResponse](t, http.MethodGet, e.PracticeURL("/contracts?view=all"), http.StatusOK, e.SignedIn).Items[0].DoulaNames
		},
		"Invoices": func() []string {
			return reqtest.Expect[payments.PracticeInvoicesResponse](t, http.MethodGet, e.PracticeURL("/invoices"), http.StatusOK, e.SignedIn).Items[0].DoulaNames
		},
	} {
		t.Run(screen, func(t *testing.T) {
			if got := read(); !slices.Equal(got, want) {
				t.Errorf("names %q, want %q", got, want)
			}
		})
	}
}
