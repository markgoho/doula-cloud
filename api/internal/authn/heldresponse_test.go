package authn_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/authn"
)

func TestHeldResponse_SendsNothingUntilReleased(t *testing.T) {
	rec := httptest.NewRecorder()
	rec.Header().Set("X-Outer", "kept")
	held := authn.Hold(rec)

	held.Header().Set("Content-Type", "application/pdf")
	held.WriteHeader(http.StatusCreated)
	if _, err := held.Write([]byte("the file")); err != nil {
		t.Fatal(err)
	}

	if rec.Body.Len() != 0 || rec.Header().Get("Content-Type") != "" {
		t.Fatalf("before Release: body %q, Content-Type %q, want nothing sent", rec.Body.String(), rec.Header().Get("Content-Type"))
	}
	if held.Refused() {
		t.Fatal("201 reads as refused")
	}

	held.Release(rec)

	if rec.Code != http.StatusCreated || rec.Body.String() != "the file" {
		t.Fatalf("after Release: %d %q, want 201 the file", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Content-Type") != "application/pdf" || rec.Header().Get("X-Outer") != "kept" {
		t.Fatalf("after Release: headers %v, want the handler's and the outer ones", rec.Header())
	}
}

func TestHeldResponse_AnErrorStatusIsRefused(t *testing.T) {
	held := authn.Hold(httptest.NewRecorder())
	held.WriteHeader(http.StatusConflict)
	if !held.Refused() {
		t.Fatal("409 does not read as refused")
	}
}

func TestHeldResponse_OnlyAFaultOfTheServersIsAFailure(t *testing.T) {
	held := authn.Hold(httptest.NewRecorder())
	held.WriteHeader(http.StatusForbidden)
	if held.Failed() {
		t.Fatal("403 reads as failed")
	}
	held.WriteHeader(http.StatusInternalServerError)
	if !held.Failed() {
		t.Fatal("500 does not read as failed")
	}
}

type wrapped struct{ http.ResponseWriter }

func (w wrapped) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func TestAfterRelease_WritesStraightThroughOnceTheHeldBodyIsSent(t *testing.T) {
	rec := httptest.NewRecorder()
	held := authn.Hold(rec)
	w := wrapped{held}
	if _, err := w.Write([]byte("held, ")); err != nil {
		t.Fatal(err)
	}
	var before string
	authn.AfterRelease(w, func() {
		before = rec.Body.String()
		if _, err := w.Write([]byte("then streamed")); err != nil {
			t.Error(err)
		}
	})
	if rec.Body.Len() != 0 || before != "" {
		t.Fatalf("before Release: sent %q, want nothing", rec.Body.String())
	}

	held.Release(rec)

	if before != "held, " || rec.Body.String() != "held, then streamed" {
		t.Fatalf("rest saw %q and the caller got %q, want the held body first", before, rec.Body.String())
	}
}

func TestAfterRelease_RunsAtOnceWhereNothingIsHeld(t *testing.T) {
	ran := false
	authn.AfterRelease(httptest.NewRecorder(), func() { ran = true })
	if !ran {
		t.Fatal("rest did not run over a writer that holds nothing")
	}
}
