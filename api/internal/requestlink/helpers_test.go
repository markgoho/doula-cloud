package requestlink_test

import (
	"database/sql"
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/requestlink"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	ownerName    = "Maya Chen"
	practiceName = "Rochester Doulas"
	// The slug the Practice's name mints.
	firstSlug = "rochester-doulas"

	onBody  = `{"enabled":true}`
	offBody = `{"enabled":false}`
)

// env is a Practice named Rochester Doulas with this package's routes
// mounted and its Owner, Maya Chen, at the screen.
type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T) *env {
	t.Helper()
	return &env{fixture.NewScene(t, mount,
		fixture.InPractice(fixture.PracticeName(practiceName)),
		fixture.SignedInAs(fixture.Owner(), fixture.StaffName(ownerName)))}
}

// mount mounts the package through requestlink.Mount, the call the BFF
// makes, so the role gates are the real ones.
func mount(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
	requestlink.Mount(g, ir, &tasknudge.FakeEnqueuer{})
}

func (e *env) linkURL() string {
	return e.PracticeURL("/request-link")
}

func rawBody(body string) reqtest.Option {
	return reqtest.Body("", []byte(body))
}

// put sends body as who and returns the answer.
func (e *env) put(who reqtest.Option, body string) requestlink.Response {
	e.T.Helper()
	return reqtest.Expect[requestlink.Response](e.T, http.MethodPut, e.linkURL(), http.StatusOK, who, rawBody(body))
}

func (e *env) get(who reqtest.Option) requestlink.Response {
	e.T.Helper()
	return reqtest.Expect[requestlink.Response](e.T, http.MethodGet, e.linkURL(), http.StatusOK, who)
}

func queuedRebuilds(t *testing.T, db *testdb.DB, practiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM site_build_outbox WHERE practice_id = $1`, practiceID)
}

func activityRows(t *testing.T, db *testdb.DB, practiceID, action string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin,
		`SELECT count(*) FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND action = $2`,
		practiceID, action)
}

func slugOf(t *testing.T, db *testdb.DB, practiceID string) string {
	t.Helper()
	return testdb.Scalar[sql.NullString](t, db.Admin, `SELECT slug FROM practices WHERE id = $1`, practiceID).String
}

// probeResult stands in for a probe having run.
func probeResult(t *testing.T, db *testdb.DB, practiceID string, state requestlink.State, detail string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practice_request_links
		    SET page_state = $2::practice_page_state, page_checked_at = now(), page_check_detail = NULLIF($3, '')
		  WHERE practice_id = $1`, practiceID, state, detail); err != nil {
		t.Fatalf("record probe: %v", err)
	}
}
