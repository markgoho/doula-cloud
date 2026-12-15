package stackswitch_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/testdb"
)

func seamEnv(value string) func(string) string {
	return env(map[string]string{stackswitch.MarkerVar: marker, stackswitch.ClearinghouseVar: value})
}

var next = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })

func statusOf(h http.Handler, method, path string) int {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), method, path, nil))
	return rec.Code
}

func TestClearinghouseSeam_UnsetMountsNothing(t *testing.T) {
	h, err := stackswitch.ClearinghouseSeam(t.Context(), env(nil), nil, clearinghouse.NewFake(), next)
	if err != nil || statusOf(h, http.MethodGet, clearinghouse.SeamPrefix+"calls") != http.StatusTeapot {
		t.Fatalf("seam = %v, want the next handler alone", err)
	}
}

func TestClearinghouseSeam_MountsOnTheStackWithTheFake(t *testing.T) {
	h, err := stackswitch.ClearinghouseSeam(t.Context(), seamEnv("1"), stackDB(t, "0").App, clearinghouse.NewFake(), next)
	if err != nil || statusOf(h, http.MethodGet, clearinghouse.SeamPrefix+"calls") != http.StatusOK || statusOf(h, http.MethodGet, "/api/x") != http.StatusTeapot {
		t.Fatalf("seam = %v, want the seam in front of the next handler", err)
	}
}

func TestClearinghouseSeam_RefusesAnythingButTheStackAndTheFake(t *testing.T) {
	if _, err := stackswitch.ClearinghouseSeam(t.Context(), seamEnv("yes"), nil, clearinghouse.NewFake(), next); err == nil {
		t.Error("accepted a value other than 1")
	}
	if _, err := stackswitch.ClearinghouseSeam(t.Context(), env(map[string]string{stackswitch.ClearinghouseVar: "1"}), stackDB(t, "0").App, clearinghouse.NewFake(), next); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the marker = %v, want ErrNotTheStack", err)
	}
	if _, err := stackswitch.ClearinghouseSeam(t.Context(), seamEnv("1"), testdb.New(t).App, clearinghouse.NewFake(), next); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the sim schema = %v, want ErrNotTheStack", err)
	}
	if _, err := stackswitch.ClearinghouseSeam(t.Context(), seamEnv("1"), stackDB(t, "0").App, clearinghouse.Unconfigured{}, next); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("with a real client = %v, want ErrNotTheStack", err)
	}
}
