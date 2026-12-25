package apierr_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
)

type thing struct {
	Name string `json:"name"`
}

type other struct {
	Size int `json:"size"`
}

func serve(h http.Handler) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", nil))
	return rec
}

func TestRespond_SendsTheDeclaredBody(t *testing.T) {
	h := apierr.Respond(func(w apierr.Reply[thing], _ *http.Request) {
		w.JSON(http.StatusCreated, thing{Name: "a"})
	})
	rec := serve(h)
	if rec.Code != http.StatusCreated || strings.TrimSpace(rec.Body.String()) != `{"name":"a"}` {
		t.Errorf("got %d %q", rec.Code, rec.Body.String())
	}
	if got := h.Responses(); !reflect.DeepEqual(got, []reflect.Type{reflect.TypeFor[thing]()}) {
		t.Errorf("Responses = %v", got)
	}
}

func TestTyped_HandsTheFunctionAWriterTypedToT(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		apierr.Typed(func(w apierr.Reply[thing], _ *http.Request, c string) {
			w.JSON(http.StatusOK, thing{Name: c})
		})(w, r, "b")
	})
	rec := serve(h)
	if strings.TrimSpace(rec.Body.String()) != `{"name":"b"}` {
		t.Errorf("got %q", rec.Body.String())
	}
}

func TestWriteJSON_RefusesABodyTheRouteDoesNotDeclare(t *testing.T) {
	h := apierr.Bind[thing](http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		apierr.WriteJSON(w, http.StatusOK, other{Size: 1})
	}))
	defer func() {
		got, _ := recover().(string)
		if !strings.Contains(got, "apierr_test.thing") || !strings.Contains(got, "apierr_test.other") {
			t.Errorf("panic = %q, want one naming both types", got)
		}
	}()
	serve(h)
	t.Error("WriteJSON accepted a body of a type the route does not declare")
}

func TestWriteJSON_AcceptsTheRoutesOwnBodyAndAnyRefusal(t *testing.T) {
	h := apierr.Bind[thing](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Has("refuse") {
			apierr.WriteError(w, "no", http.StatusConflict)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, thing{Name: "b"})
	}))
	if rec := serve(h); rec.Code != http.StatusOK {
		t.Errorf("own body: %d", rec.Code)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/?refuse", nil))
	if rec.Code != http.StatusConflict {
		t.Errorf("refusal: %d", rec.Code)
	}
}

func TestEndpoint_AlsoDeclaresAnotherBody(t *testing.T) {
	h := apierr.Bind[thing](http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		apierr.WriteJSON(w, http.StatusConflict, other{Size: 2})
	})).Also(reflect.TypeFor[other]())
	if rec := serve(h); rec.Code != http.StatusConflict {
		t.Errorf("an Also body was refused: %d", rec.Code)
	}
	want := []reflect.Type{reflect.TypeFor[thing](), reflect.TypeFor[other]()}
	if got := h.Responses(); !reflect.DeepEqual(got, want) {
		t.Errorf("Responses = %v, want %v", got, want)
	}
}

func TestEndpoint_ThroughKeepsTheDeclaration(t *testing.T) {
	var wrapped bool
	h := apierr.Bind[thing](http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		apierr.WriteJSON(w, http.StatusOK, thing{})
	})).Through(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			wrapped = true
			next.ServeHTTP(w, r)
		})
	})
	serve(h)
	if !wrapped {
		t.Error("the wrapper did not run")
	}
	if got := apierr.ResponsesOf(h); !reflect.DeepEqual(got, []reflect.Type{reflect.TypeFor[thing]()}) {
		t.Errorf("ResponsesOf = %v", got)
	}
}

func TestResponsesOf_IsEmptyForAHandlerThatDeclaresNothing_AndNoBodyForOneThatSaysSo(t *testing.T) {
	if got := apierr.ResponsesOf(http.NotFoundHandler()); got != nil {
		t.Errorf("an undeclared handler has Responses %v", got)
	}
	none := apierr.Respond(func(w apierr.Reply[apierr.NoBody], _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	if got := apierr.ResponsesOf(none); !reflect.DeepEqual(got, []reflect.Type{reflect.TypeFor[apierr.NoBody]()}) {
		t.Errorf("a route with no body has Responses %v", got)
	}
	if rec := serve(none); rec.Code != http.StatusNoContent {
		t.Errorf("code = %d", rec.Code)
	}
}

func TestReply_UnwrapsToTheWriterUnderneath(t *testing.T) {
	var innermost http.ResponseWriter
	rec := httptest.NewRecorder()
	h := apierr.Respond(func(w apierr.Reply[thing], _ *http.Request) {
		innermost = w
		for {
			wrapper, ok := innermost.(interface{ Unwrap() http.ResponseWriter })
			if !ok {
				return
			}
			innermost = wrapper.Unwrap()
		}
	}).Also(reflect.TypeFor[other]())

	h.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", nil))

	if innermost != http.ResponseWriter(rec) {
		t.Fatalf("unwrapped to %T, want the server's own writer", innermost)
	}
}
