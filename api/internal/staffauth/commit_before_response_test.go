package staffauth_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// jscpd:ignore-start -- the Client portal's own commit-before-response test (clientauth) has the same shape over its own middleware

type firstByteWatcher struct {
	http.ResponseWriter
	visibleAtFirstByte *int
	seen               bool
	count              func() int
}

func (w *firstByteWatcher) observe() {
	if !w.seen {
		w.seen = true
		*w.visibleAtFirstByte = w.count()
	}
}

func (w *firstByteWatcher) WriteHeader(status int) {
	w.observe()
	w.ResponseWriter.WriteHeader(status)
}

func (w *firstByteWatcher) Write(b []byte) (int, error) {
	w.observe()
	return w.ResponseWriter.Write(b) //nolint:wrapcheck // test double for http.ResponseWriter
}

// serveAsStaff runs handler behind Middleware for a fresh Staff member at a
// new Practice, with a table commit_marker the handler may write to.
func serveAsStaff(t *testing.T, markerDDL string, handler http.HandlerFunc, w func(http.ResponseWriter) http.ResponseWriter, db *testdb.DB) *httptest.ResponseRecorder {
	t.Helper()
	const identityUID = "staff-writing-before-responding"
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, identityUID, []string{doulaRole}, employeeType)
	session := authntest.SeedSession(t, db.App, identityUID)
	if _, err := db.Admin.ExecContext(t.Context(), markerDDL+`; GRANT INSERT ON commit_marker TO app_runtime`); err != nil {
		t.Fatal(err)
	}

	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/practices/"+practiceID+"/ping", nil)
	req.SetPathValue("practiceId", practiceID)
	authntest.AddSessionCookie(req, session)
	staffauth.Middleware(db.App)(handler).ServeHTTP(w(rec), req)
	return rec
}

func TestMiddleware_CommitsTheHandlersWritesBeforeAnyResponseByteLeaves(t *testing.T) {
	db := testdb.New(t)
	visible := -1
	rec := serveAsStaff(t, `CREATE TABLE commit_marker (id int)`, func(w http.ResponseWriter, r *http.Request) {
		tx, _ := staffauth.Tx(r.Context())
		if _, err := tx.ExecContext(r.Context(), `INSERT INTO commit_marker VALUES (1)`); err != nil {
			t.Error(err)
		}
		_, _ = w.Write([]byte(strings.Repeat("x", 64<<10)))
	}, func(rec http.ResponseWriter) http.ResponseWriter {
		return &firstByteWatcher{ResponseWriter: rec, visibleAtFirstByte: &visible, count: func() int {
			return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM commit_marker`)
		}}
	}, db)

	if rec.Code != http.StatusOK || rec.Body.Len() != 64<<10 {
		t.Fatalf("status %d, %d body bytes, want the handler's whole response", rec.Code, rec.Body.Len())
	}
	if visible != 1 {
		t.Fatalf("committed marker rows at the first response byte = %d, want 1: a served response must never outrun its transaction", visible)
	}
}

func TestMiddleware_ARefusalStandsWhenItsCommitFails(t *testing.T) {
	db := testdb.New(t)
	rec := serveAsStaff(t, `CREATE TABLE commit_marker (id int PRIMARY KEY DEFERRABLE INITIALLY DEFERRED)`, func(w http.ResponseWriter, r *http.Request) {
		tx, _ := staffauth.Tx(r.Context())
		if _, err := tx.ExecContext(r.Context(), `INSERT INTO commit_marker VALUES (1), (1)`); err != nil {
			t.Error(err)
		}
		http.Error(w, "already there", http.StatusConflict)
	}, func(rec http.ResponseWriter) http.ResponseWriter { return rec }, db)

	if rec.Code != http.StatusConflict {
		t.Fatalf("status = %d, want the handler's own 409", rec.Code)
	}
}

func TestMiddleware_AFailedCommitAnswers500AndSendsNoBody(t *testing.T) {
	db := testdb.New(t)
	rec := serveAsStaff(t, `CREATE TABLE commit_marker (id int PRIMARY KEY DEFERRABLE INITIALLY DEFERRED)`, func(w http.ResponseWriter, r *http.Request) {
		tx, _ := staffauth.Tx(r.Context())
		if _, err := tx.ExecContext(r.Context(), `INSERT INTO commit_marker VALUES (1), (1)`); err != nil {
			t.Error(err)
		}
		w.Header().Set("Content-Type", "application/pdf")
		_, _ = w.Write([]byte("the file"))
	}, func(rec http.ResponseWriter) http.ResponseWriter { return rec }, db)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500 when the commit fails", rec.Code)
	}
	if strings.Contains(rec.Body.String(), "the file") || rec.Header().Get("Content-Type") == "application/pdf" {
		t.Fatalf("a failed commit leaked the handler's response: %q %q", rec.Header().Get("Content-Type"), rec.Body.String())
	}
}

// jscpd:ignore-end
