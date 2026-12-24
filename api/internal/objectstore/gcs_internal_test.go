package objectstore

import (
	"errors"
	"fmt"
	"net/http"
	"testing"

	"cloud.google.com/go/storage"
	"google.golang.org/api/googleapi"
)

// TestWrapGetError_NotExistMapsToErrNotFound proves GCSStore.Get's error
// mapping without a real GCS bucket: fed storage.ErrObjectNotExist
// directly, the same sentinel the GCS client library returns for a
// missing object, rather than one earned over the network.
func TestWrapGetError_NotExistMapsToErrNotFound(t *testing.T) {
	err := wrapGetError("some/path", storage.ErrObjectNotExist)
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestWrapDeleteError_AMissingObjectIsASuccess(t *testing.T) {
	if err := wrapDeleteError("some/path", nil); err != nil {
		t.Fatalf("err = %v, want nil", err)
	}
	if err := wrapDeleteError("some/path", storage.ErrObjectNotExist); err != nil {
		t.Fatalf("err = %v, want nil for a missing object", err)
	}
}

func TestWrapDeleteError_OtherErrorsPassThrough(t *testing.T) {
	cause := errors.New("simulated network failure")
	if err := wrapDeleteError("some/path", cause); !errors.Is(err, cause) {
		t.Fatalf("err = %v, want it to wrap %v", err, cause)
	}
}

func TestWrapDeleteError_OnlyARefusalOfTheObjectIsErrRefused(t *testing.T) {
	for _, tc := range []struct {
		code            int
		reason          string
		refused, denied bool
	}{
		{http.StatusForbidden, "objectUnderActiveHold", true, false},
		{http.StatusForbidden, "retentionPolicyNotMet", true, false},
		{http.StatusForbidden, "forbidden", true, true},
		{http.StatusForbidden, "insufficientPermissions", true, true},
		{http.StatusForbidden, "accountDisabled", false, false},
		{http.StatusForbidden, "", false, false},
		{http.StatusUnauthorized, "authError", false, false},
		{http.StatusPreconditionFailed, "orgPolicyConstraintFailed", false, false},
		{http.StatusTooManyRequests, "rateLimitExceeded", false, false},
		{http.StatusServiceUnavailable, "backendError", false, false},
	} {
		cause := &googleapi.Error{Code: tc.code, Errors: []googleapi.ErrorItem{{Reason: tc.reason}}}
		err := wrapDeleteError("some/path", fmt.Errorf("storage: %w", cause))
		if errors.Is(err, ErrRefused) != tc.refused || errors.Is(err, ErrDenied) != tc.denied || !errors.Is(err, cause) {
			t.Errorf("%d %s: err = %v, want refused = %t, denied = %t", tc.code, tc.reason, err, tc.refused, tc.denied)
		}
	}
}

// TestWrapGetError_OtherErrorsPassThrough proves a non-not-found failure
// (a genuine storage-layer problem) is neither swallowed nor misreported
// as ErrNotFound.
func TestWrapGetError_OtherErrorsPassThrough(t *testing.T) {
	cause := errors.New("simulated network failure")
	err := wrapGetError("some/path", cause)
	if errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want not ErrNotFound", err)
	}
	if !errors.Is(err, cause) {
		t.Fatalf("err = %v, want it to wrap %v", err, cause)
	}
}
