package storedobject_test

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/storedobject"
	"doula-cloud/api/internal/testdb"
)

var began = time.Date(2027, 1, 4, 9, 0, 0, 0, time.UTC)

// refuses stores a file no Message names, whose delete the store answers with
// why.
func (e *env) refuses(name string, why error) string {
	e.T.Helper()
	path := e.keep("messages/" + e.Engagement.ID + "/" + name)
	if e.store.refused == nil {
		e.store.refused = map[string]error{}
	}
	e.store.refused[path] = why
	return path
}

// drains calls the drain at now with all four sweeps and one more outbox after
// them, and answers its status, what it logged, and whether that outbox ran.
func (e *env) drains(now time.Time) (status int, logged string, reached bool) {
	e.T.Helper()
	var registrations []outbox.Registration
	for _, prefix := range []string{storedobject.SignedPDFs, storedobject.MessageAttachments, storedobject.EnrollmentTaskPDFs, storedobject.StaffPictures} {
		registrations = append(registrations, outbox.Registration{Path: "/" + prefix, Door: outbox.NotificationDoor, Worker: storedobject.Sweeper{Store: e.store, Prefix: prefix}})
	}
	registrations = append(registrations, outbox.Registration{Path: "/after", Worker: processor(func(context.Context, *sql.Tx) error {
		reached = true
		return nil
	})})
	r := httptest.NewRequestWithContext(clock.Into(e.T.Context(), func() time.Time { return now }), http.MethodPost, outbox.DrainPath, nil)
	r.Header.Set("X-Internal-Secret", "secret")
	w := httptest.NewRecorder()
	logged = logs(func() {
		outbox.DrainHandler(e.DB.App, internalauth.FromSecret("secret"), registrations).ServeHTTP(w, r)
	})
	return w.Code, logged, reached
}

type processor func(context.Context, *sql.Tx) error

func (p processor) ProcessPending(ctx context.Context, tx *sql.Tx) error { return p(ctx, tx) }

func (e *env) recorded() []string {
	e.T.Helper()
	return testdb.Column[string](e.T, e.DB.Admin, `SELECT path FROM refused_stored_objects ORDER BY path`)
}

func TestSweep_GoesOnPastAFileTheStoreRefusesToDelete(t *testing.T) {
	for name, why := range map[string]error{"held": objectstore.ErrRefused, "access denied": objectstore.ErrDenied} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			kept := e.refuses("a", why)
			samePage, picture := e.keep(e.messageBeside()), e.keep("staff-pictures/"+e.Staff.ID+"/"+unnamedFile+".jpg")

			for run := range 2 {
				if status, logged, reached := e.drains(began); status != http.StatusOK || !reached {
					t.Fatalf("run %d: drain = %d, next outbox ran = %t, want 200 and true: %s", run, status, reached, logged)
				}
			}

			if e.has(kept) != 1 || e.has(samePage, picture) != 0 {
				t.Errorf("stored: refused = %d, others = %d, want 1 and 0", e.has(kept), e.has(samePage, picture))
			}
		})
	}
}

func TestSweep_ReportsARefusedFileOnceADayUntilItIsGone(t *testing.T) {
	e := newEnv(t)
	held := e.refuses("a", objectstore.ErrRefused)
	const line = "the store refuses to delete "

	for _, tc := range []struct {
		after    time.Duration
		reported int
	}{
		{0, 1}, {5 * time.Minute, 0}, {23*time.Hour + 55*time.Minute, 0}, {24 * time.Hour, 1}, {24*time.Hour + 5*time.Minute, 0},
	} {
		_, logged, _ := e.drains(began.Add(tc.after))
		if got := strings.Count(logged, line+held+", since 2027-01-04T09:00:00Z, one of 1 under messages/"); got != tc.reported {
			t.Errorf("after %s: %d reports, want %d: %s", tc.after, got, tc.reported, logged)
		}
		if strings.Contains(logged, "which no row names") {
			t.Errorf("after %s: log = %q, which reads as a deletion", tc.after, logged)
		}
	}
	if got := e.recorded(); len(got) != 1 || got[0] != held {
		t.Errorf("recorded = %q, want %q", got, held)
	}

	e.store.refused = nil
	for range 2 {
		e.drains(began.Add(25 * time.Hour))
	}
	e.requireStored()
	if got := e.recorded(); len(got) != 0 {
		t.Errorf("recorded = %q, want none once the file is deleted", got)
	}
}

func TestSweep_KeepsARefusalOnAPageItIsNotOn(t *testing.T) {
	e := newEnv(t)
	first := e.unnamedAt('0')
	e.store.refused = map[string]error{first: objectstore.ErrRefused}
	e.fills('1', storedobject.PageSize)
	last := e.unnamedAt('f')

	for range 2 {
		e.sweeps(messages)
	}

	if e.has(first, last) != 1 {
		t.Error("the sweep did not go on to the page after the refused file's")
	}
	if got := e.recorded(); len(got) != 1 || got[0] != first {
		t.Errorf("recorded = %q, want %q", got, first)
	}
}

func TestSweep_AFailureOfTheStoreFailsTheDrainAndKeepsThePlace(t *testing.T) {
	for _, tc := range []struct {
		name  string
		fails func(*env)
	}{
		{"it cannot list", func(e *env) { e.store.unlisted = true }},
		{"it cannot delete", func(e *env) {
			e.keep(e.messageBeside())
			e.store.stuck = true
		}},
		{"it denies access to every file", func(e *env) {
			e.refuses("a", objectstore.ErrDenied)
			e.refuses("b", objectstore.ErrDenied)
		}},
		{"it refuses more files than are skipped", func(e *env) {
			for i := range storedobject.MaxRefused + 1 {
				e.refuses(fmt.Sprintf("%06d", i), objectstore.ErrRefused)
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`INSERT INTO stored_object_sweeps (prefix, next_path) VALUES ($1, 'messages/')`, messages)
			tc.fails(e)

			status, logged, reached := e.drains(began)

			if status != http.StatusInternalServerError || !reached {
				t.Errorf("drain = %d, next outbox ran = %t, want 500 and true: %s", status, reached, logged)
			}
			if at := testdb.Scalar[string](t, e.DB.Admin, `SELECT next_path FROM stored_object_sweeps WHERE prefix = $1`, messages); at != "messages/" {
				t.Errorf("place = %q, want it kept", at)
			}
			if got := e.recorded(); len(got) != 0 {
				t.Errorf("recorded = %q, want none", got)
			}
		})
	}
}

func TestSweep_SkipsAsManyFilesAsItMay(t *testing.T) {
	e := newEnv(t)
	for i := range storedobject.MaxRefused {
		e.refuses(fmt.Sprintf("%06d", i), objectstore.ErrRefused)
	}

	if status, logged, _ := e.drains(began); status != http.StatusOK {
		t.Errorf("drain = %d, want 200: %s", status, logged)
	}
	if got := len(e.recorded()); got != storedobject.MaxRefused {
		t.Errorf("recorded = %d, want %d", got, storedobject.MaxRefused)
	}
}
