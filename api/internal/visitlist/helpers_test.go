package visitlist_test

import (
	"database/sql"
	"net/http"
	"os"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
	"doula-cloud/api/internal/visitlist"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

var now = time.Date(2027, 3, 4, 17, 0, 0, 0, time.UTC)

const (
	carSeat   = "How the car seat goes in"
	feeding   = "Night feeds"
	hospital  = "Hospital bag"
	clientsMe = "Jordan Client"
	nobodyID  = "00000000-0000-4000-8000-000000000000"
)

type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		visitlist.Mount(g, ir, app)
		visit.Mount(g, ir, &tasknudge.FakeEnqueuer{})
	}
	base := []fixture.SceneOption{fixture.At(now), fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName(clientsMe))}
	return &env{fixture.NewScene(t, mount, append(base, opts...)...)}
}

// later moves the clock and signs both sides in again.
func (e *env) later(at time.Time) {
	e.T.Helper()
	e.MoveClockTo(at)
	e.SignedIn, e.AsClient = e.As(e.Staff), e.As(e.Engagement.Client)
}

// planned adds a Visit starting in after now, with no planned end unless
// lasting is above zero.
func (e *env) planned(in, lasting time.Duration) string {
	e.T.Helper()
	var end *time.Time
	if lasting > 0 {
		end = new(now.Add(in + lasting))
	}
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4) RETURNING id::text`,
		e.Engagement.ID, e.Staff.ID, now.Add(in), end)
}

func (e *env) move(visitID string, in time.Duration) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET scheduled_at = $2 WHERE id = $1`, visitID, now.Add(in))
}

func (e *env) cancel(visitID string) {
	e.T.Helper()
	e.Exec(`UPDATE visits SET scheduled_at = NULL, scheduled_end_at = NULL WHERE id = $1`, visitID)
}

func (e *env) portalURL(path string) string {
	return e.URL("/api/portal/engagements/" + e.Engagement.ID + "/visit-list" + path)
}

func (e *env) staffURL(path string) string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/visit-list" + path)
}

func words(text string) reqtest.Option { return reqtest.JSON(visitlist.AddInput{Text: text}) }

func (e *env) clientAdds(text string, opts ...reqtest.Option) visitlist.PortalItem {
	e.T.Helper()
	return reqtest.Expect[visitlist.PortalItem](e.T, http.MethodPost, e.portalURL(""), http.StatusCreated, append([]reqtest.Option{e.AsClient, words(text)}, opts...)...)
}

func (e *env) staffAddsNightFeeds(opts ...reqtest.Option) visitlist.Item {
	e.T.Helper()
	return reqtest.Expect[visitlist.Item](e.T, http.MethodPost, e.staffURL(""), http.StatusCreated, append([]reqtest.Option{e.SignedIn, words(feeding)}, opts...)...)
}

func (e *env) done(itemID string) visitlist.Item {
	e.T.Helper()
	return reqtest.Expect[visitlist.Item](e.T, http.MethodPut, e.staffURL("/"+itemID+"/done"), http.StatusOK, e.SignedIn)
}

func (e *env) portalList() visitlist.PortalList {
	e.T.Helper()
	return reqtest.Expect[visitlist.PortalList](e.T, http.MethodGet, e.portalURL(""), http.StatusOK, e.AsClient)
}

func (e *env) visits() visit.ListResponse {
	e.T.Helper()
	return reqtest.Expect[visit.ListResponse](e.T, http.MethodGet, e.PracticeURL("/engagements/"+e.Engagement.ID+"/visits"), http.StatusOK, e.SignedIn)
}

// onVisit is the words of the items Staff read on visitID.
func (e *env) onVisit(visitID string) []string {
	e.T.Helper()
	list := e.visits()
	for _, v := range slices.Concat(list.Upcoming, list.Items) {
		if v.VisitID == visitID {
			return texts(v.ListItems)
		}
	}
	e.T.Fatalf("no Visit %s in the list", visitID)
	return nil
}

func texts(items []visitlist.Item) []string {
	out := []string{}
	for _, i := range items {
		out = append(out, i.Text)
	}
	return out
}

func (e *env) clientReads() []string {
	e.T.Helper()
	out := []string{}
	for _, i := range e.portalList().Items {
		out = append(out, i.Text)
	}
	return out
}

func requireTexts(t *testing.T, where string, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("%s = %v, want %v", where, got, want)
	}
}

func refuse(t *testing.T, method, url string, want int, opts ...reqtest.Option) apierr.APIError {
	t.Helper()
	return reqtest.Expect[apierr.APIError](t, method, url, want, opts...)
}

// ledger is each entry about the list, oldest first by action.
func (e *env) ledger() []string {
	e.T.Helper()
	return testdb.Column[string](e.T, e.DB.Admin,
		`SELECT action || ' by ' || COALESCE(actor_client_id, actor_staff_id)::text || ' item ' || (diff->>'visitListItemId') || ' visit ' || COALESCE(diff->>'visitId', 'none')
		   FROM activity WHERE subject_id = $1 AND action LIKE 'visit_list%' ORDER BY created_at, action`, e.Engagement.ID)
}
