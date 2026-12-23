package staffauth_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	ownerOnlyRefused    = "You need to be an owner of this Practice to do that."
	ownerOrAdminRefused = "You need to be an owner or admin of this Practice to do that."

	inviteAddress = "roster@example.test"
)

func membershipOf(roles ...string) staffauth.UpdateMembershipRequest {
	return staffauth.UpdateMembershipRequest{Roles: roles, EmploymentType: employeeType}
}

// rosterAct is one request to a roster route.
type rosterAct struct {
	method, path string
	body         any
}

func editMember(staffID string, next staffauth.UpdateMembershipRequest) rosterAct {
	return rosterAct{http.MethodPatch, "/staff/" + staffID + "/membership", next}
}

func removeMember(staffID string) rosterAct {
	return rosterAct{method: http.MethodDelete, path: "/staff/" + staffID + "/membership"}
}

func endMemberSessions(staffID string) rosterAct {
	return rosterAct{method: http.MethodDelete, path: "/staff/" + staffID + "/sessions"}
}

func readRecovery(staffID string) rosterAct {
	return rosterAct{method: http.MethodGet, path: "/staff/" + staffID + "/mfa-recovery"}
}

func vouchFor(staffID string) rosterAct {
	return rosterAct{method: http.MethodPost, path: "/staff/" + staffID + "/mfa-recovery/vouch"}
}

func inviteAs(address string, roles ...string) rosterAct {
	return rosterAct{http.MethodPost, "/staff/invitations", staffauth.InviteRequest{Email: address, Roles: roles, EmploymentType: employeeType}}
}

func editInvitation(invitationID string, next staffauth.UpdateMembershipRequest) rosterAct {
	return rosterAct{http.MethodPatch, "/staff/invitations/" + invitationID + "/membership", next}
}

func revokeInvitation(invitationID string) rosterAct {
	return rosterAct{method: http.MethodPost, path: "/staff/invitations/" + invitationID + "/revoke"}
}

// try sends a as who, confirmed and freshly signed in, and returns the
// status and the refusal, if it is one.
func (e *env) try(who reqtest.Option, a rosterAct) (status int, refusal apierr.APIError) {
	e.T.Helper()
	opts := []reqtest.Option{who, confirmed, reqtest.Header("Authorization", "Bearer "+freshToken)}
	if a.body != nil {
		opts = append(opts, reqtest.JSON(a.body))
	}
	resp := reqtest.Do(e.T, a.method, e.PracticeURL(a.path), opts...)
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= http.StatusBadRequest {
		refusal = reqtest.Decode[apierr.APIError](e.T, resp)
	}
	return resp.StatusCode, refusal
}

func (e *env) requireRefused(who reqtest.Option, a rosterAct, message string) {
	e.T.Helper()
	status, refusal := e.try(who, a)
	if status != http.StatusForbidden || refusal.Code != apierr.CodeForbidden || refusal.Message != message {
		e.T.Errorf("%s %s = %d %+v, want 403 FORBIDDEN %q", a.method, a.path, status, refusal, message)
	}
}

func (e *env) requireDone(who reqtest.Option, a rosterAct, want int) {
	e.T.Helper()
	if status, refusal := e.try(who, a); status != want {
		e.T.Fatalf("%s %s = %d %+v, want %d", a.method, a.path, status, refusal, want)
	}
}

// newAdminEnv is an Admin at the screen, freshly signed in, at a Practice
// that owner runs.
func newAdminEnv(t *testing.T) (e *env, owner fixture.StaffRecord) {
	t.Helper()
	e = newVouchEnv(t, []fixture.StaffOption{fixture.Admin()}, freshOwner())
	owner = e.Colleague(fixture.Owner())
	e.accounts.Seed(owner.UID, "owner@example.test", true)
	e.accounts.EnrollTOTP(owner.UID)
	return e, owner
}

func (e *env) rolesOf(staffID string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT COALESCE((SELECT array_to_string(roles, ',') || '/' || employment_type::text FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2), 'none')`,
		e.Practice.ID, staffID)
}

func (e *env) invitationOffers(address string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT array_to_string(roles, ',') || '/' || status::text || '/' || token_digest FROM practice_invitations WHERE practice_id = $1 AND address = $2`,
		e.Practice.ID, address)
}

func (e *env) liveCodes(uid string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM auth_tokens WHERE identity_uid = $1 AND used_at IS NULL`, uid)
}

// TestRoster_AnAdminDoesTheWork is #4250's first list, each act on somebody
// who is not an Owner, and each recorded against the Admin.
func TestRoster_AnAdminDoesTheWork(t *testing.T) {
	for _, role := range []string{doulaRole, adminRole} {
		t.Run("on "+role, func(t *testing.T) {
			e, _ := newAdminEnv(t)
			colleague := e.Colleague(fixture.Roles(role))
			e.accounts.Seed(colleague.UID, "colleague@example.test", true)
			e.accounts.EnrollTOTP(colleague.UID)

			e.requireDone(e.SignedIn, inviteAs(inviteAddress, role), http.StatusCreated)
			e.requireDone(e.SignedIn, inviteAs(inviteAddress, role), http.StatusOK)
			invitationID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM practice_invitations WHERE address = $1`, inviteAddress)
			e.requireDone(e.SignedIn, editInvitation(invitationID, membershipOf(adminRole, doulaRole)), http.StatusOK)
			e.requireDone(e.SignedIn, revokeInvitation(invitationID), http.StatusNoContent)
			e.requireDone(e.SignedIn, readRecovery(colleague.ID), http.StatusOK)
			e.requireDone(e.SignedIn, vouchFor(colleague.ID), http.StatusNoContent)
			e.requireDone(e.SignedIn, endMemberSessions(colleague.ID), http.StatusNoContent)
			e.requireDone(e.SignedIn, editMember(colleague.ID, staffauth.UpdateMembershipRequest{
				Roles: []string{adminRole, doulaRole}, EmploymentType: contractorType,
			}), http.StatusOK)
			e.requireDone(e.SignedIn, removeMember(colleague.ID), http.StatusNoContent)

			recorded := testdb.Column[string](t, e.DB.Admin, `SELECT DISTINCT action FROM activity WHERE actor_staff_id = $1 ORDER BY action`, e.Staff.ID)
			want := "employment_type_changed removed roles_changed sessions_ended staff_invitation_changed staff_invitation_resent staff_invitation_revoked staff_invited"
			if got := strings.Join(recorded, " "); got != want {
				t.Errorf("recorded against the Admin = %s, want %s", got, want)
			}
			if by := testdb.Scalar[string](t, e.DB.Admin, `SELECT vouched_by_staff_id FROM staff_mfa_recovery_vouches WHERE staff_id = $1`, colleague.ID); by != e.Staff.ID {
				t.Errorf("vouched by %s, want the Admin %s", by, e.Staff.ID)
			}
		})
	}
}

// TestRoster_NoAdminActReachesTheOwnerRole walks every chain #4250 names,
// one after the other at one Practice, so that an act that got through
// would be there for the next to build on. At the end the Owner is the only
// Owner, is still signed in, and still has a second factor nobody can clear.
func TestRoster_NoAdminActReachesTheOwnerRole(t *testing.T) {
	e, owner := newAdminEnv(t)
	otherAdmin := e.Colleague(fixture.Admin())
	doula := e.Colleague()
	asOwner := e.As(owner)
	ownerInvitation, _ := e.invite("next-owner@example.test", "{owner}", employeeType, time.Now().Add(time.Hour))
	offered := e.invitationOffers("next-owner@example.test")

	refused := func(name string, a rosterAct) {
		t.Run(name, func(*testing.T) { e.requireRefused(e.SignedIn, a, ownerOnlyRefused) })
	}

	refused("invites a new person as Owner", inviteAs("accomplice@example.test", ownerRole))
	refused("invites a new person as Owner among other roles", inviteAs("accomplice@example.test", doulaRole, ownerRole))

	e.requireDone(e.SignedIn, inviteAs("accomplice@example.test", adminRole), http.StatusCreated)
	accomplice := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM practice_invitations WHERE address = 'accomplice@example.test'`)
	refused("turns an Admin's invitation into an Owner's", editInvitation(accomplice, membershipOf(adminRole, ownerRole)))
	refused("invites the same address again as Owner", inviteAs("accomplice@example.test", ownerRole))

	refused("narrows an Owner's invitation", editInvitation(ownerInvitation, membershipOf(doulaRole)))
	refused("withdraws an Owner's invitation", revokeInvitation(ownerInvitation))
	t.Run("invites an address already invited as Owner", func(t *testing.T) {
		e.requireRefused(e.SignedIn, inviteAs("Next-Owner@example.test", doulaRole), staffauth.MsgInvitedAsOwner)
		if got := e.invitationOffers("next-owner@example.test"); got != offered {
			t.Fatalf("invitation = %s, want it left as %s", got, offered)
		}
	})

	refused("makes themself an Owner", editMember(e.Staff.ID, membershipOf(ownerRole, adminRole)))
	refused("makes another Admin an Owner", editMember(otherAdmin.ID, membershipOf(ownerRole, adminRole)))
	refused("makes a Doula an Owner", editMember(doula.ID, membershipOf(ownerRole)))

	refused("takes the role off the Owner", editMember(owner.ID, membershipOf(doulaRole)))
	refused("changes only the Owner's employment type", editMember(owner.ID, staffauth.UpdateMembershipRequest{Roles: []string{ownerRole}, EmploymentType: contractorType}))
	refused("removes the Owner", removeMember(owner.ID))
	refused("signs the Owner out", endMemberSessions(owner.ID))
	refused("reads the Owner's second factor", readRecovery(owner.ID))
	refused("vouches for the Owner", vouchFor(owner.ID))

	t.Run("vouches for themself", func(t *testing.T) {
		status, refusal := e.try(e.SignedIn, vouchFor(e.Staff.ID))
		if status != http.StatusBadRequest || refusal.Code != apierr.CodeInvalidArgument || !strings.Contains(refusal.Message, "your own account") {
			t.Fatalf("vouch for themself = %d %+v, want 400 INVALID_ARGUMENT", status, refusal)
		}
	})

	t.Run("removes the only other Admin, which is allowed", func(*testing.T) {
		e.requireDone(e.SignedIn, removeMember(otherAdmin.ID), http.StatusNoContent)
		e.requireRefused(e.SignedIn, editMember(e.Staff.ID, membershipOf(ownerRole)), ownerOnlyRefused)
		e.requireRefused(e.SignedIn, removeMember(owner.ID), ownerOnlyRefused)
	})

	owners := testdb.Column[string](t, e.DB.Admin, `SELECT staff_id::text FROM practice_memberships WHERE practice_id = $1 AND 'owner' = ANY(roles)`, e.Practice.ID)
	if len(owners) != 1 || owners[0] != owner.ID {
		t.Fatalf("Owners = %v, want only %s", owners, owner.ID)
	}
	if got := e.rolesOf(owner.ID); got != ownerRole+"/"+employeeType {
		t.Fatalf("the Owner's Membership = %s, want it untouched", got)
	}
	if n := e.liveCodes(owner.UID) + e.liveCodes(e.Staff.UID); n != 0 {
		t.Fatalf("recovery codes = %d, want none for the Owner or the Admin", n)
	}
	e.requireDone(asOwner, readRecovery(doula.ID), http.StatusOK)
}

func TestRoster_ADoulaDoesNone(t *testing.T) {
	e := newVouchEnv(t, []fixture.StaffOption{fixture.Doula()}, freshOwner())
	e.Colleague(fixture.Owner())
	colleague := e.enrolledColleague()
	invitationID, _ := e.inviteLive(inviteAddress, employeeType)

	for _, a := range []rosterAct{
		inviteAs("another@example.test", doulaRole),
		editInvitation(invitationID, membershipOf(adminRole)),
		revokeInvitation(invitationID),
		editMember(colleague.ID, membershipOf(adminRole)),
		editMember(e.Staff.ID, membershipOf(adminRole)),
		removeMember(colleague.ID),
		endMemberSessions(colleague.ID),
		readRecovery(colleague.ID),
		vouchFor(colleague.ID),
	} {
		e.requireRefused(e.SignedIn, a, ownerOrAdminRefused)
	}
	e.requireNothingIssued()
}

func TestRoster_AnOwnerActsOnAnOwner(t *testing.T) {
	e := newVouchEnv(t, []fixture.StaffOption{fixture.Owner()}, freshOwner())
	other := e.Colleague(fixture.Owner())
	e.accounts.Seed(other.UID, "other-owner@example.test", true)
	e.accounts.EnrollTOTP(other.UID)

	e.requireDone(e.SignedIn, inviteAs(inviteAddress, ownerRole), http.StatusCreated)
	e.requireDone(e.SignedIn, inviteAs(inviteAddress, ownerRole), http.StatusOK)
	e.requireDone(e.SignedIn, vouchFor(other.ID), http.StatusNoContent)
	e.requireDone(e.SignedIn, endMemberSessions(other.ID), http.StatusNoContent)
	e.requireDone(e.SignedIn, editMember(other.ID, membershipOf(ownerRole, adminRole)), http.StatusOK)
	if n := e.liveCodes(other.UID); n != 1 {
		t.Fatalf("codes = %d, want an edit that leaves an Owner an Owner to leave the code live", n)
	}
	e.requireDone(e.SignedIn, removeMember(other.ID), http.StatusNoContent)
}

// TestRoster_ACodeEndsWhenThePersonBecomesAnOwner: an Admin vouches for a
// Doula, the Doula is made an Owner inside the code's 24 hours, and the code
// in the Admin's mailbox would clear an Owner's second factor.
func TestRoster_ACodeEndsWhenThePersonBecomesAnOwner(t *testing.T) {
	t.Run("by a change of roles", func(t *testing.T) {
		e, owner := newAdminEnv(t)
		colleague := e.enrolledColleague()
		e.requireDone(e.SignedIn, vouchFor(colleague.ID), http.StatusNoContent)

		e.requireDone(e.As(owner), editMember(colleague.ID, membershipOf(ownerRole)), http.StatusOK)

		if n := e.liveCodes(colleague.UID); n != 0 {
			t.Fatalf("live codes = %d, want none once the person is an Owner", n)
		}
	})

	t.Run("by accepting an invitation at another Practice", func(t *testing.T) {
		e, _ := newInviteeEnv(t, "joins-uid", "joins@example.com")
		elsewhere := fixture.Practice(t, e.DB)
		person := fixture.Staff(t, e.DB, elsewhere, fixture.StaffUID("joins-uid"))
		e.Exec(`UPDATE staff SET email = 'joins@example.com' WHERE id = $1`, person.ID)
		admin := fixture.Staff(t, e.DB, elsewhere, fixture.Admin())
		seedIssuedCode(t, e.DB, person.UID, person.ID, admin.ID)
		_, token := e.invite("joins@example.com", "{owner}", employeeType, time.Now().Add(time.Hour))

		e.accept(staffauth.AcceptInviteRequest{WorkState: "NY", InviteToken: token, FirstName: "Jo", LastName: "Ins"})

		if n := e.liveCodes(person.UID); n != 0 {
			t.Fatalf("live codes = %d, want none once the person is an Owner", n)
		}
	})
}

const (
	holdPractice   = `SELECT 1 FROM practices WHERE id = $1 FOR UPDATE`
	holdInvitation = `SELECT 1 FROM practice_invitations WHERE id = $1 FOR UPDATE`
	holdMembership = `SELECT 1 FROM practice_memberships WHERE staff_id = $1 FOR UPDATE`
)

type actor struct {
	who reqtest.Option
	act rosterAct
}

// race holds the row hold names, starts each act once the one before it is
// waiting on a lock, and lets them all go. Postgres serves a row's waiters
// in the order they came, so the first act is the one that wins.
func (e *env) race(hold, id string, acts ...actor) []int {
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
	answers := make([]chan int, len(acts))
	for i, a := range acts {
		answers[i] = make(chan int, 1)
		go func() {
			defer close(answers[i])
			status, _ := e.try(a.who, a.act)
			answers[i] <- status
		}()
		e.awaitLockWaiters(i + 1)
	}
	if err := held.Rollback(); err != nil {
		e.T.Fatalf("let the row go: %v", err)
	}
	got := make([]int, len(acts))
	for i := range answers {
		got[i] = <-answers[i]
	}
	return got
	// jscpd:ignore-end
}

// jscpd:ignore-start -- the lock probe each concurrency test keeps beside itself (#4216)
func (e *env) awaitLockWaiters(want int) {
	e.T.Helper()
	waiting := 0
	for deadline := time.Now().Add(time.Minute); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if waiting = testdb.Scalar[int](e.T, e.DB.Admin,
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`); waiting == want {
			return
		}
	}
	e.T.Fatalf("acts waiting on a lock = %d, want %d", waiting, want)
}

// jscpd:ignore-end

func (e *env) requireAnswers(got []int, want ...int) {
	e.T.Helper()
	for i := range want {
		if got[i] != want[i] {
			e.T.Fatalf("answers = %v, want %v", got, want)
		}
	}
}

// TestRoster_AnAdminMeetsAnOwnersPromotion: the Admin's act arrives while
// the person is not an Owner and is decided after an Owner has made them
// one.
func TestRoster_AnAdminMeetsAnOwnersPromotion(t *testing.T) {
	cases := map[string]struct {
		hold string
		act  func(staffID string) rosterAct
	}{
		"editing":              {holdPractice, func(id string) rosterAct { return editMember(id, membershipOf(adminRole)) }},
		"removing":             {holdPractice, removeMember},
		"vouching":             {holdMembership, vouchFor},
		"ending every session": {holdMembership, endMemberSessions},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e, owner := newAdminEnv(t)
			colleague := e.enrolledColleague()
			id := colleague.ID
			if tc.hold == holdPractice {
				id = e.Practice.ID
			}

			got := e.race(tc.hold, id,
				actor{e.As(owner), editMember(colleague.ID, membershipOf(ownerRole))},
				actor{e.SignedIn, tc.act(colleague.ID)})

			e.requireAnswers(got, http.StatusOK, http.StatusForbidden)
			if roles := e.rolesOf(colleague.ID); roles != ownerRole+"/"+employeeType {
				t.Fatalf("Membership = %s, want the Owner the first act made", roles)
			}
			if n := e.liveCodes(colleague.UID); n != 0 {
				t.Fatalf("live codes = %d, want none", n)
			}
		})
	}
}

func TestRoster_AnAdminMeetsAnInvitationMadeAnOwners(t *testing.T) {
	cases := map[string]func(invitationID string) rosterAct{
		"changing":       func(id string) rosterAct { return editInvitation(id, membershipOf(adminRole)) },
		"withdrawing":    revokeInvitation,
		"inviting again": func(string) rosterAct { return inviteAs(inviteAddress, doulaRole) },
	}
	for name, act := range cases {
		t.Run(name, func(t *testing.T) {
			e, owner := newAdminEnv(t)
			invitationID, _ := e.inviteLive(inviteAddress, employeeType)

			got := e.race(holdInvitation, invitationID,
				actor{e.As(owner), editInvitation(invitationID, membershipOf(ownerRole))},
				actor{e.SignedIn, act(invitationID)})

			e.requireAnswers(got, http.StatusOK, http.StatusForbidden)
			if offers := e.invitationOffers(inviteAddress); !strings.HasPrefix(offers, ownerRole+"/pending/") {
				t.Fatalf("invitation = %s, want the pending Owner's the first act made", offers)
			}
		})
	}
}

// TestRoster_TwoOwnersAtOnceLeaveOne: each Owner's act is allowed while the
// other is an Owner, so whichever comes second is decided on what the first
// left.
func TestRoster_TwoOwnersAtOnceLeaveOne(t *testing.T) {
	cases := map[string]struct {
		acts func(first, second string) (rosterAct, rosterAct)
		want int
	}{
		"each takes the role off the other": {func(first, second string) (rosterAct, rosterAct) {
			return editMember(second, membershipOf(adminRole)), editMember(first, membershipOf(adminRole))
		}, http.StatusForbidden},
		"each removes the other": {func(first, second string) (rosterAct, rosterAct) {
			return removeMember(second), removeMember(first)
		}, http.StatusForbidden},
		"each gives the role up": {func(first, second string) (rosterAct, rosterAct) {
			return editMember(first, membershipOf(adminRole)), editMember(second, membershipOf(adminRole))
		}, http.StatusConflict},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Owner()), withVerifier(authntest.Verifier{}))
			other := e.Colleague(fixture.Owner())
			first, second := tc.acts(e.Staff.ID, other.ID)

			got := e.race(holdPractice, e.Practice.ID, actor{e.SignedIn, first}, actor{e.As(other), second})

			if got[0] >= http.StatusBadRequest || got[1] != tc.want {
				t.Fatalf("answers = %v, want the first done and the second %d", got, tc.want)
			}
			owners := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practice_memberships WHERE practice_id = $1 AND 'owner' = ANY(roles)`, e.Practice.ID)
			if owners != 1 {
				t.Fatalf("Owners = %d, want one left", owners)
			}
		})
	}
}
