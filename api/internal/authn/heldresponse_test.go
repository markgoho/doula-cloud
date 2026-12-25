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

func TestAfterRelease_WritesStraightThroughOnceReleased(t *testing.T) {
	rec := httptest.NewRecorder()
	held := authn.Hold(rec)
	w := wrapped{held}
	_, _ = w.Write([]byte("held "))

	authn.AfterRelease(w, func() {
		if rec.Body.String() != "held " {
			t.Errorf("the rest ran before the held body was sent: %q", rec.Body.String())
		}
		_, _ = w.Write([]byte("streamed"))
	})
	if rec.Body.Len() != 0 {
		t.Fatalf("before Release: body %q, want nothing sent", rec.Body.String())
	}

	held.Release(rec)

	if rec.Body.String() != "held streamed" {
		t.Fatalf("body = %q, want the held part and then the rest", rec.Body.String())
	}
}

func TestAfterRelease_RunsAtOnceWhenNothingIsHeld(t *testing.T) {
	ran := false
	authn.AfterRelease(httptest.NewRecorder(), func() { ran = true })
	if !ran {
		t.Fatal("the rest never ran")
	}
}
