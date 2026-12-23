package staffauth_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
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
// before the act began. Both have a second factor, so whichever becomes the only
// Owner is issued saved codes, on a row of their own that the other act writes.
func newTwoOwnersEnv(t *testing.T) (e *env, other fixture.StaffRecord) {
	t.Helper()
	e = newSoleStaffEnv(t, fixture.Owner())
	other = e.Colleague(fixture.Owner())
	e.accounts.Seed(other.UID, "other-owner@example.com", true)
	seedEnrolled(t, e.DB, e.Staff.ID)
	seedEnrolled(t, e.DB, other.ID)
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

// shareSecondPractice makes everybody named an Owner of one more Practice,
// and returns the two Practices in the order deletion locks them.
func (e *env) shareSecondPractice(owners ...fixture.StaffRecord) (first, second string) {
	e.T.Helper()
	shared := fixture.Practice(e.T, e.DB, fixture.PracticeName("Second Practice"))
	for _, o := range owners {
		e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
			 VALUES ($1, $2, '{owner}', 'employee')`, shared.ID, o.ID)
	}
	if shared.ID < e.Practice.ID {
		return shared.ID, e.Practice.ID
	}
	return e.Practice.ID, shared.ID
}

// TestDeleteLoginHandler_TwoPeopleWhoShareTwoPractices: the first deletion
// holds one Practice and is stopped at the other when the second arrives. They
// take the two in one order, so the second waits for the first and neither
// stops the other for good.
func TestDeleteLoginHandler_TwoPeopleWhoShareTwoPractices(t *testing.T) {
	t.Run("the only two Owners", func(t *testing.T) {
		e, other := newTwoOwnersEnv(t)
		first, second := e.shareSecondPractice(e.Staff, other)

		one, two := e.overlap(holdPractice, second, e.deletingLogin(e.As(other)), e.deletingLogin(e.SignedIn))

		e.requireAnswers([]int{one, two}, http.StatusNoContent, http.StatusConflict)
		e.requireOwnersLeft(1, first)
		e.requireOwnersLeft(1, second)
		requireNotErased(t, e)
	})

	t.Run("with an Owner who stays, and is issued saved codes", func(t *testing.T) {
		e, other := newTwoOwnersEnv(t)
		stays := e.Colleague(fixture.Owner())
		seedEnrolled(t, e.DB, stays.ID)
		first, second := e.shareSecondPractice(other, stays, e.Staff)

		one, two := e.overlap(holdPractice, second, e.deletingLogin(e.As(other)), e.deletingLogin(e.SignedIn))

		e.requireAnswers([]int{one, two}, http.StatusNoContent, http.StatusNoContent)
		e.requireOwnersLeft(1, first)
		e.requireOwnersLeft(1, second)
	})
}

// TestDeleteLoginHandler_ARemovalFinishesFirst: the Membership is gone by the
// time the deletion holds the Practice, so it ends nothing there twice.
func TestDeleteLoginHandler_ARemovalFinishesFirst(t *testing.T) {
	e := newDeleter(t, fixture.Doula())
	owner := e.Colleague(fixture.Owner())
	e.Exec(`UPDATE staff SET last_active_at = now()`)

	removal, deletion := e.overlap(holdStaff, owner.ID,
		e.acting(e.As(owner), removeMember(e.Staff.ID)), e.deletingLogin(e.SignedIn))

	e.requireAnswers([]int{removal, deletion}, http.StatusNoContent, http.StatusNoContent)
	if by := testdb.Column[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE subject_id = $1 AND action = 'removed'`, e.Staff.ID); len(by) != 1 || by[0] != owner.ID {
		t.Fatalf("removals recorded by %v, want the Owner's alone", by)
	}
}

// TestDeleteLoginHandler_RefusalLeavesEveryPracticeAlone: the only Owner of
// one Practice is a Doula at another, and is refused at both.
func TestDeleteLoginHandler_RefusalLeavesEveryPracticeAlone(t *testing.T) {
	e := newSoleStaffEnv(t, fixture.Owner())
	elsewhere := e.contractAtSecondPractice("{doula}")
	offerID := e.openOffer(&e.Staff.ID, nil)

	e.deleteLogin(http.StatusConflict, e.SignedIn, true)

	requireNotErased(t, e)
	if n := countRows(t, e.DB, `SELECT count(*) FROM practice_memberships WHERE staff_id = $1 AND practice_id IN ($2, $3)`, e.Staff.ID, e.Practice.ID, elsewhere.ID); n != 2 {
		t.Fatalf("Memberships = %d, want both kept", n)
	}
	if state := testdb.Scalar[string](t, e.DB.Admin, `SELECT state::text FROM engagement_offers WHERE id = $1`, offerID); state != "offered" {
		t.Fatalf("Offer = %s, want it still open", state)
	}
}

// TestDeleteLoginHandler_OverlapsJoining: a person who accepts an invitation,
// or starts a Practice, as their login is deleted never leaves a Membership on
// the row that no longer names them.
func TestDeleteLoginHandler_OverlapsJoining(t *testing.T) {
	setup := func(t *testing.T) (e *env, person fixture.StaffRecord, invitationID string, accepting func() int) {
		t.Helper()
		e, _ = newInviteeEnv(t, "joins-uid", "joins@example.com")
		person = fixture.Staff(t, e.DB, fixture.Practice(t, e.DB), fixture.StaffUID("joins-uid"))
		invitationID, token := e.invite("joins@example.com", "{owner}", employeeType, time.Now().Add(time.Hour))
		return e, person, invitationID, func() int {
			resp := e.acceptResponse(staffauth.AcceptInviteRequest{InviteToken: token})
			defer func() { _ = resp.Body.Close() }()
			return resp.StatusCode
		}
	}
	requireNoMembership := func(t *testing.T, e *env, staffID string) {
		t.Helper()
		if n := countRows(t, e.DB, `SELECT count(*) FROM practice_memberships WHERE staff_id = $1`, staffID); n != 0 {
			t.Fatalf("Memberships on the deleted login = %d, want none", n)
		}
	}

	t.Run("an invitation accepted second", func(t *testing.T) {
		e, person, _, accepting := setup(t)

		deletion, accepted := e.overlap(holdSessions, person.UID, e.deletingLogin(e.As(person)), accepting)

		e.requireAnswers([]int{deletion, accepted}, http.StatusNoContent, http.StatusNotFound)
		requireNoMembership(t, e, person.ID)
	})

	t.Run("an invitation accepted first", func(t *testing.T) {
		e, person, invitationID, accepting := setup(t)

		accepted, deletion := e.overlap(holdInvitation, invitationID, accepting, e.deletingLogin(e.As(person)))

		e.requireAnswers([]int{accepted, deletion}, http.StatusOK, http.StatusNoContent)
		requireNoMembership(t, e, person.ID)
	})

	t.Run("a Practice started second", func(t *testing.T) {
		e, person, _, _ := setup(t)
		e.Exec(`DELETE FROM practice_memberships WHERE staff_id = $1`, person.ID)
		asPerson := e.As(person)

		deletion, started := e.overlap(holdSessions, person.UID, e.deletingLogin(asPerson), func() int {
			resp := reqtest.Do(t, http.MethodPost, e.URL(startPracticePath), asPerson,
				reqtest.JSON(staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "NY", Timezone: signupZone}))
			defer func() { _ = resp.Body.Close() }()
			return resp.StatusCode
		})

		e.requireAnswers([]int{deletion, started}, http.StatusNoContent, http.StatusNotFound)
		requireNoMembership(t, e, person.ID)
	})
}
