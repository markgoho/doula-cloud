package clientauth_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/testdb"
)

// firstByteWatcher counts the marker rows visible to a separate connection at
// the instant the handler's first response byte is written.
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

func TestMiddleware_CommitsTheHandlersWritesBeforeAnyResponseByteLeaves(t *testing.T) {
	db := testdb.New(t)
	const identityUID = portalaccount.Prefix + "client-writing-before-responding"
	_, engagementID := seedClientWithEngagement(t, db, identityUID)
	session := authntest.SeedSession(t, db.App, identityUID)

	if _, err := db.Admin.ExecContext(t.Context(),
		`CREATE TABLE commit_marker (id int); GRANT INSERT ON commit_marker TO app_runtime`); err != nil {
		t.Fatal(err)
	}

	handler := clientauth.Middleware(db.App)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tx, _ := clientauth.Tx(r.Context())
		if _, err := tx.ExecContext(r.Context(), `INSERT INTO commit_marker VALUES (1)`); err != nil {
			t.Error(err)
		}
		_, _ = w.Write([]byte(strings.Repeat("x", 64<<10)))
	}))

	visible := -1
	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/portal/engagements/"+engagementID+"/ping", nil)
	req.SetPathValue("engagementId", engagementID)
	req.Header.Set("Cookie", "__session="+session)
	handler.ServeHTTP(&firstByteWatcher{ResponseWriter: rec, visibleAtFirstByte: &visible, count: func() int {
		return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM commit_marker`)
	}}, req)

	if rec.Code != http.StatusOK || rec.Body.Len() != 64<<10 {
		t.Fatalf("status %d, %d body bytes, want the handler's whole response", rec.Code, rec.Body.Len())
	}
	if visible != 1 {
		t.Fatalf("committed marker rows at the first response byte = %d, want 1: a served response must never outrun its transaction", visible)
	}
}
