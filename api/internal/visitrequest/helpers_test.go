package visitrequest_test

import (
	"database/sql"
	"net/http"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
	"doula-cloud/api/internal/visitrequest"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// now is the instant every request is served at: noon on a Thursday in the
// Practice's zone, so the Practice's today is 2026-12-17.
var now = time.Date(2026, 12, 17, 17, 0, 0, 0, time.UTC)

const (
	evening         = visitrequest.TimeEvening
	morning         = visitrequest.TimeMorning
	mornings        = "Mornings"
	secondClient    = "Second Client"
	fieldDays       = "days"
	noWayIn         = "no way into the portal"
	noAddress       = "no address on file"
	endPortalAccess = `DELETE FROM client_portal_users WHERE client_id = $1`
	removeAddress   = `UPDATE clients SET email = NULL WHERE id = $1`
	loggedAsked     = "visit_requested/client"

	today    = "2026-12-17"
	lastDay  = "2026-12-30"
	pastDay  = "2026-12-16"
	beyond   = "2026-12-31"
	nextWeek = "2026-12-22"
)

type env struct {
	*fixture.Scene
}

type envOption = fixture.SceneOption

func newEnv(t *testing.T, opts ...envOption) *env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		visitrequest.Mount(g, ir, app)
		visit.Mount(g, ir, &tasknudge.FakeEnqueuer{})
		message.Mount(g, ir, app, objectstore.NewMemoryStore(), push.NewFakePusher())
		engagement.Mount(g, ir)
	}
	base := []envOption{fixture.At(now), fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName("Jordan Client"))}
	return &env{fixture.NewScene(t, mount, append(base, opts...)...)}
}

func (e *env) portalURL() string {
	return e.URL("/api/portal/engagements/" + e.Engagement.ID + "/visit-request")
}

func (e *env) listURL(query string) string {
	return e.PracticeURL("/visit-requests" + query)
}

func (e *env) visitsURL() string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/visits")
}

func (e *env) messagesURL() string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/messages")
}

func (e *env) ask(in visitrequest.Input) visitrequest.Request {
	e.T.Helper()
	return reqtest.Expect[visitrequest.Request](e.T, http.MethodPost, e.portalURL(), http.StatusCreated, e.AsClient, reqtest.JSON(in))
}

func (e *env) state() visitrequest.PortalState {
	e.T.Helper()
	return reqtest.Expect[visitrequest.PortalState](e.T, http.MethodGet, e.portalURL(), http.StatusOK, e.AsClient)
}

func (e *env) list() visitrequest.ListResponse {
	e.T.Helper()
	return reqtest.Expect[visitrequest.ListResponse](e.T, http.MethodGet, e.listURL(""), http.StatusOK, e.SignedIn)
}

// refuse sends a request that must be refused, and returns the error body.
func refuse(t *testing.T, method, url string, want int, opts ...reqtest.Option) apierr.APIError {
	t.Helper()
	return reqtest.Expect[apierr.APIError](t, method, url, want, opts...)
}

func oneDay() visitrequest.Input {
	return visitrequest.Input{Days: []string{nextWeek}}
}

func (e *env) count(query string, args ...any) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, query, args...)
}

// jscpd:ignore-start -- a plain read of one text column, the same shape as every other test's
func (e *env) actions() []string {
	e.T.Helper()
	rows, err := e.DB.Admin.QueryContext(e.T.Context(),
		`SELECT action || '/' || actor_kind::text FROM activity WHERE subject_id = $1 AND action LIKE 'visit_request%' ORDER BY created_at, id`, e.Engagement.ID)
	if err != nil {
		e.T.Fatalf("read activity: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			e.T.Fatalf("scan activity: %v", err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		e.T.Fatalf("read activity: %v", err)
	}
	return out
}

// jscpd:ignore-end
