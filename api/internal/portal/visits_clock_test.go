package portal_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
)

// TestVisitsHandler_HasHappenedAtScheduledAtOnTheRequestClock is #1992's
// edge for listPortalVisits: a Visit one microsecond in the request
// clock's future has not happened, and one scheduled at that very instant
// has. The clock is fixed by clock.Middleware, so only a rule read from
// clock.Now(ctx) can pass.
func TestVisitsHandler_HasHappenedAtScheduledAtOnTheRequestClock(t *testing.T) {
	now := time.Now().Add(time.Hour).Truncate(time.Microsecond).UTC()
	e := newEnv(t, fixture.At(now))
	atNow := e.visit(now)
	justAfter := e.visit(now.Add(time.Microsecond))

	happened := map[string]bool{}
	for _, v := range e.visitsPage("").Items {
		happened[v.VisitID] = v.HasHappened
	}
	if len(happened) != 2 || happened[justAfter] || !happened[atNow] {
		t.Fatalf("hasHappened = %v, want %q false and %q true", happened, justAfter, atNow)
	}
}

// #3935: a Visit with a planned end has happened once that end passes, so
// one that began at 10pm has not at 2am.
func TestVisitsHandler_AnOvernightVisitHasNotHappenedUntilItsPlannedEnd(t *testing.T) {
	now := time.Now().Add(time.Hour).Truncate(time.Microsecond).UTC()
	e := newEnv(t, fixture.At(now))
	goingOn := e.visit(now.Add(-4 * time.Hour))
	ended := e.visit(now.Add(-8 * time.Hour))
	e.Exec(`UPDATE visits SET scheduled_end_at = $1 WHERE id = $2`, now.Add(4*time.Hour), goingOn)
	e.Exec(`UPDATE visits SET scheduled_end_at = $1 WHERE id = $2`, now, ended)

	happened := map[string]bool{}
	for _, v := range e.visitsPage("").Items {
		happened[v.VisitID] = v.HasHappened
	}
	if len(happened) != 2 || happened[goingOn] || !happened[ended] {
		t.Fatalf("hasHappened = %v, want %q false and %q true", happened, goingOn, ended)
	}
}
