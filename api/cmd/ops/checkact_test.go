package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// requireNotFound requires a check page and its act, at /api/practices/<id><suffix>,
// to answer 404 for a malformed id, an unknown one and a deleted Practice's.
func requireNotFound(t *testing.T, s *opsStack, suffix string, body any) {
	t.Helper()
	cookie := s.signedInCookie()
	gone := testdb.SeedPractice(t, s.db, "Gone")
	testdb.SeedPracticeDeletion(t, s.db, gone, listSignedUp, listGrantedAt, &listGrantedAt)

	for _, id := range []string{malformedPracticeID, unknownPracticeID, gone} {
		if w := s.send(http.MethodGet, "/api/practices/"+id+suffix, cookie, nil, nil); w.Code != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404", id, w.Code)
		}
		if w := s.postKeyed("/api/practices/"+id+suffix, cookie, "k", body); w.Code != http.StatusNotFound {
			t.Errorf("%s: act status = %d, want 404", id, w.Code)
		}
	}
}

// requireReplay requires a retry under the same key to answer what the first request did.
func requireReplay(t *testing.T, first, second *httptest.ResponseRecorder) {
	t.Helper()
	if second.Code != http.StatusOK || second.Body.String() != first.Body.String() {
		t.Errorf("retry = %d %s, want 200 %s", second.Code, second.Body, first.Body)
	}
}

// requireConflict requires a 409 saying want.
func requireConflict(t *testing.T, w *httptest.ResponseRecorder, want string) {
	t.Helper()
	if w.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body %s", w.Code, w.Body)
	}
	if got := decodeError(t, w).Message; got != want {
		t.Errorf("message = %q, want %q", got, want)
	}
}
