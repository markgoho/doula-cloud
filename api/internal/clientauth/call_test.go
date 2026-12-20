package clientauth_test

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_HandsOverWhatMiddlewareResolved(t *testing.T) {
	db := testdb.New(t)
	const identityUID = portalaccount.Prefix + "client-for-call"
	clientID, engagementID := seedClientWithEngagement(t, db, identityUID)

	mux := http.NewServeMux()
	mux.Handle("/portal/engagements/{engagementId}/ping", clientauth.Middleware(db.App)(
		clientauth.Handler(func(w http.ResponseWriter, _ *http.Request, c clientauth.Call) {
			if c.Tx == nil || c.ClientID != clientID || c.EngagementID != engagementID || c.IdentityUID != identityUID {
				http.Error(w, "wrong Call", http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		}),
	))
	srv := httptest.NewServer(mux)
	defer srv.Close()

	reqtest.ExpectStatus(t, http.MethodGet, pingURL(srv, engagementID), http.StatusNoContent, reqtest.Session(authntest.SeedSession(t, db.App, identityUID)))
}

func TestHandlerOf_HandsOverWhatMiddlewareResolvedAndWritesItsBody(t *testing.T) {
	db := testdb.New(t)
	const identityUID = portalaccount.Prefix + "client-for-handler-of"
	_, engagementID := seedClientWithEngagement(t, db, identityUID)

	type body struct {
		Ok bool `json:"ok"`
	}
	mux := http.NewServeMux()
	mux.Handle("/portal/engagements/{engagementId}/ping", clientauth.Middleware(db.App)(
		clientauth.HandlerOf(func(w apierr.Reply[body], _ *http.Request, _ clientauth.Call) {
			w.JSON(http.StatusOK, body{Ok: true})
		}),
	))
	srv := httptest.NewServer(mux)
	defer srv.Close()

	reqtest.ExpectStatus(t, http.MethodGet, pingURL(srv, engagementID), http.StatusOK, reqtest.Session(authntest.SeedSession(t, db.App, identityUID)))
}

func TestHandlerOf_DeclaresItsBodyAndStillRefusesWithoutMiddleware(t *testing.T) {
	type body struct{}
	h := clientauth.HandlerOf(func(apierr.Reply[body], *http.Request, clientauth.Call) {
		t.Fatal("handler ran without Middleware")
	})
	if got := h.Responses(); len(got) != 1 || got[0] != reflect.TypeFor[body]() {
		t.Errorf("Responses = %v", got)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
}

func TestHandler_AnswersInternalErrorWhenMiddlewareNeverRan(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	clientauth.Handler(func(http.ResponseWriter, *http.Request, clientauth.Call) {
		t.Fatal("handler ran without Middleware")
	}).ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
}
