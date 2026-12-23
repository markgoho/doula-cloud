package staffauth_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	holdStaff    = `SELECT 1 FROM staff WHERE id = $1 FOR UPDATE`
	holdSessions = `SELECT 1 FROM sessions WHERE identity_uid = $1 FOR UPDATE`

	ownersLeft = `SELECT count(*) FROM practice_memberships WHERE practice_id = $1 AND 'owner' = ANY(roles)`
)

// deletingLogin and acting are the two kinds of request an overlap is made of.
func (e *env) deletingLogin(who reqtest.Option) func() int {
	return func() int {
		resp := reqtest.Do(e.T, http.MethodDelete, e.URL("/api/staff/account"), who, confirmed)
		defer func() { _ = resp.Body.Close() }()
		return resp.StatusCode
	}
}

func (e *env) acting(who reqtest.Option, a rosterAct) func() int {
	return func() int {
		status, _ := e.try(who, a)
		return status
	}
}

// overlap holds the row hold names, sends first and waits until it is stopped
// on that row, part of the way through. It then sends second, and lets the
// row go once second has answered or is waiting too: a second act that takes
// no lock the first one holds runs to its end inside the first.
func (e *env) overlap(hold, id string, first, second func() int) (firstStatus, secondStatus int) {
	e.T.Helper()
	e.DB.OptOutOfOneConnectionPool("the acts overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	if _, err := held.ExecContext(e.T.Context(), hold, id); err != nil {
		e.T.Fatalf("hold the row: %v", err)
	}
	// jscpd:ignore-end
	send := func(act func() int) chan int {
		answer := make(chan int, 1)
		go func() {
			defer close(answer)
			answer <- act()
		}()
		return answer
	}
	firstAnswer := send(first)
	e.awaitLockWaiters(1)
	secondAnswer := send(second)
	deadline := time.Now().Add(time.Minute)
	for len(secondAnswer) == 0 && testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`) < 2 {
		if time.Now().After(deadline) {
			e.T.Fatal("the second act neither answered nor waited")
		}
		time.Sleep(5 * time.Millisecond)
	}
	if err := held.Rollback(); err != nil {
		e.T.Fatalf("let the row go: %v", err)
	}
	return <-firstAnswer, <-secondAnswer
}

// newTwoOwnersEnv is a Practice two Owners run. The one at the screen has a
// second browser, so its session row can be held without stopping sign-in,
// and neither has an activity stamp due, which would stop on a held staff row
// before the act began.
func newTwoOwnersEnv(t *testing.T) (e *env, other fixture.StaffRecord) {
	t.Helper()
	e = newSoleStaffEnv(t, fixture.Owner())
	other = e.Colleague(fixture.Owner())
	e.accounts.Seed(other.UID, "other-owner@example.com", true)
	e.Exec(`UPDATE staff SET last_active_at = now()`)
	return e, other
}

func (e *env) requireOwnersLeft(want int, practiceID string) {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin, ownersLeft, practiceID); n != want {
		e.T.Fatalf("Owners left = %d, want %d", n, want)
	}
}

// TestDeleteLoginHandler_OverlapsTheOtherOwnersLastAct: one Owner deletes
// their login while the other stops being an Owner. Each is allowed while the
// other is still an Owner, so whichever comes second is decided on what the
// first left.
func TestDeleteLoginHandler_OverlapsTheOtherOwnersLastAct(t *testing.T) {
	acts := map[string]struct {
		act  func(staffID string) rosterAct
		done int
	}{
		"demoted": {func(id string) rosterAct { return editMember(id, membershipOf(adminRole)) }, http.StatusOK},
		"removed": {removeMember, http.StatusNoContent},
	}
	for name, tc := range acts {
		t.Run(name+" first", func(t *testing.T) {
			e, other := newTwoOwnersEnv(t)

			act, deletion := e.overlap(holdStaff, other.ID,
				e.acting(e.As(other), tc.act(other.ID)), e.deletingLogin(e.SignedIn))

			e.requireOwnersLeft(1, e.Practice.ID)
			e.requireAnswers([]int{act, deletion}, tc.done, http.StatusConflict)
			requireNotErased(t, e)
		})
		t.Run(name+" second", func(t *testing.T) {
			e, other := newTwoOwnersEnv(t)

			deletion, act := e.overlap(holdSessions, e.Staff.UID,
				e.deletingLogin(e.SignedIn), e.acting(e.As(other), tc.act(other.ID)))

			e.requireOwnersLeft(1, e.Practice.ID)
			e.requireAnswers([]int{deletion, act}, http.StatusNoContent, http.StatusConflict)
		})
		t.Run(name+" second, by the one who is leaving", func(t *testing.T) {
			e, other := newTwoOwnersEnv(t)
			otherBrowser := reqtest.Session(authntest.SeedSession(t, e.DB.App, e.Staff.UID))

			deletion, act := e.overlap(holdSessions, e.Staff.UID,
				e.deletingLogin(e.SignedIn), e.acting(otherBrowser, tc.act(other.ID)))

			e.requireOwnersLeft(1, e.Practice.ID)
			e.requireAnswers([]int{deletion, act}, http.StatusNoContent, http.StatusForbidden)
		})
	}
}
