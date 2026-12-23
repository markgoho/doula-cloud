// Package pagecursortest says what a list's next cursor holds, for the test
// of a list whose cursor travels in a URL: a URL is written to the request
// log, so such a cursor may hold when a row was written and the row's id, and
// nothing about a person (#4011).
package pagecursortest

import (
	"reflect"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pagecursor"

	"github.com/google/uuid"
)

// RequireTimeAndID fails the test unless cursor decodes to exactly the
// instant at and the row id. A list whose rows do not carry one of them
// passes the zero value: a zero at has to be an instant in the past, and an
// empty id has to be a UUID.
func RequireTimeAndID(t *testing.T, cursor *string, at time.Time, id string) {
	t.Helper()
	if cursor == nil {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatal("the page carries no cursor")
	}
	got, err := pagecursor.Decode(*cursor)
	if err != nil {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatalf("the cursor is not a time and an id: %v", err)
	}
	if at.IsZero() && got.At.Before(clock.Now(t.Context()).Add(time.Minute)) {
		at = got.At
	}
	if id == "" && uuid.Validate(got.ID) == nil {
		id = got.ID
	}
	if !got.At.Equal(at) || got.ID != id {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatalf("the cursor holds %v and %q, want only the row's %v and %q", got.At, got.ID, at, id)
	}
}

// RequireKeyed fails the test unless cursor is the keyed cursor want.
func RequireKeyed(t *testing.T, cursor *string, want pagecursor.Keyed) {
	t.Helper()
	if cursor == nil {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatal("the page carries no cursor")
	}
	got, err := pagecursor.DecodeKeyed(*cursor, want.Order)
	if err != nil {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatalf("the cursor is not one of order %q: %v", want.Order, err)
	}
	if !reflect.DeepEqual(got, want) {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatalf("the cursor holds %+v, want %+v", got, want)
	}
}
