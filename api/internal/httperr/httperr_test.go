package httperr_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"testing"

	"doula-cloud/api/internal/httperr"
)

func TestWithoutURL(t *testing.T) {
	failed := fmt.Errorf("send: %w", &url.Error{Op: "Delete", URL: "https://api.example.test/bounces/jane@example.test", Err: context.DeadlineExceeded})
	got := httperr.WithoutURL(failed)
	if strings.Contains(got.Error(), "jane") {
		t.Errorf("error = %q, want no request URL in it", got)
	}
	if !errors.Is(got, context.DeadlineExceeded) {
		t.Errorf("error = %v, want the cause kept", got)
	}

	other := errors.New("no request was made")
	if got := httperr.WithoutURL(other); !errors.Is(got, other) {
		t.Errorf("error = %v, want %v unchanged", got, other)
	}
}
