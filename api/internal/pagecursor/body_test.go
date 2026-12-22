package pagecursor_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/pagecursor"
)

func TestRefuseInURL(t *testing.T) {
	for target, refused := range map[string]bool{"/x": false, "/x?cursor=": false, "/x?cursor=abc": true} {
		rec := httptest.NewRecorder()
		got := pagecursor.RefuseInURL(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, target, nil), "/x/list")
		if got != refused {
			t.Errorf("RefuseInURL(%s) = %v, want %v", target, got, refused)
		}
		if !refused {
			continue
		}
		if body := rec.Body.String(); rec.Code != http.StatusBadRequest || !strings.Contains(body, string(apierr.CodeCursorInURL)) ||
			!strings.Contains(body, "/x/list") || strings.Contains(body, "abc") {
			t.Errorf("answer = %d %s, want a 400 that names the POST and not the cursor", rec.Code, body)
		}
	}
}

func TestFromBody(t *testing.T) {
	post := func(body string) (string, bool, int) {
		rec := httptest.NewRecorder()
		cursor, ok := pagecursor.FromBody(rec, httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/x/list", strings.NewReader(body)))
		return cursor, ok, rec.Code
	}
	if cursor, ok, _ := post(`{"cursor":"abc"}`); !ok || cursor != "abc" {
		t.Errorf("a body with a cursor = (%q, %v), want it read", cursor, ok)
	}
	if cursor, ok, _ := post(`{}`); !ok || cursor != "" {
		t.Errorf("a body with none = (%q, %v), want the first page", cursor, ok)
	}
	if _, ok, code := post(`{`); ok || code != http.StatusBadRequest {
		t.Errorf("a body that is not JSON = (%v, %d), want a 400", ok, code)
	}
}
