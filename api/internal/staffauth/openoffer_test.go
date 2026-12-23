package staffauth_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// openOffer makes an Offer on an Engagement of its own, held by staffID or by
// invitationID, whichever is given.
func (e *env) openOffer(staffID, invitationID *string) (offerID string) {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `INSERT INTO engagement_offers
		     (engagement_id, staff_id, invitation_id, employment_type, amount_cents, client_first_initial, client_area, due_date, offered_by, expires_at)
		 VALUES ($1, $2, $3, 'contractor', 52000, 'R', 'North side', now() + interval '90 days', $4, now() + interval '7 days')
		 RETURNING id`, e.AnotherEngagement().ID, staffID, invitationID, e.Staff.ID)
}

// requireHeld sends each act and requires the 409 that says to withdraw the
// Offer first, with state reading the same after it.
func (e *env) requireHeld(state func() string, acts map[string]rosterAct) {
	e.T.Helper()
	before := state()
	for message, act := range acts {
		status, refusal := e.try(e.SignedIn, act)
		if status != http.StatusConflict || refusal.Code != apierr.CodeOfferStillOpen || refusal.Message != message {
			e.T.Errorf("%s %s = %d %+v, want 409 %s %q", act.method, act.path, status, refusal, apierr.CodeOfferStillOpen, message)
		}
		if after := state(); after != before {
			e.T.Errorf("%s %s moved %q to %q", act.method, act.path, before, after)
		}
	}
}

// The whole refusal, each way an Offer closes, and what overlaps an Offer
// being sent are in the offer package, which mounts both sets of routes.
func TestOpenOffer_HoldsTheMembership(t *testing.T) {
	e, _ := newAdminEnv(t)
	colleague := e.Colleague(fixture.Roles(doulaRole))
	first := e.openOffer(&colleague.ID, nil)
	state := func() string { return e.rolesOf(colleague.ID) }
	without := editMember(colleague.ID, membershipOf(adminRole))

	e.requireHeld(state, map[string]rosterAct{
		"Withdraw the open Offer before you take away the Doula role.": without,
		"Withdraw the open Offer before you remove this Staff member.": removeMember(colleague.ID),
	})
	second := e.openOffer(&colleague.ID, nil)
	e.requireHeld(state, map[string]rosterAct{"Withdraw the open Offers before you take away the Doula role.": without})

	e.requireDone(e.SignedIn, editMember(colleague.ID, membershipOf(adminRole, doulaRole)), http.StatusOK)
	e.Exec(`UPDATE engagement_offers SET expires_at = now() - interval '1 hour' WHERE id IN ($1, $2)`, first, second)
	e.requireDone(e.SignedIn, without, http.StatusOK)
	e.requireDone(e.SignedIn, removeMember(colleague.ID), http.StatusNoContent)
}

func TestOpenOffer_HoldsTheInvitation(t *testing.T) {
	e, _ := newAdminEnv(t)
	invitationID, _ := e.invite(inviteAddress, "{doula}", employeeType, time.Now().Add(time.Hour))
	offerID := e.openOffer(nil, &invitationID)
	state := func() string { return e.invitationOffers(inviteAddress) }
	without := editInvitation(invitationID, membershipOf(adminRole))
	again := inviteAs(inviteAddress, adminRole)

	const takeAway = "Withdraw the open Offer before you take away the Doula role."
	e.requireHeld(state, map[string]rosterAct{takeAway: without, "Withdraw the open Offer before you revoke this invitation.": revokeInvitation(invitationID)})
	e.requireHeld(state, map[string]rosterAct{takeAway: again})

	e.requireDone(e.SignedIn, inviteAs(inviteAddress, adminRole, doulaRole), http.StatusOK)
	e.Exec(`UPDATE engagement_offers SET expires_at = now() - interval '1 hour' WHERE id = $1`, offerID)
	e.requireDone(e.SignedIn, without, http.StatusOK)
	e.requireDone(e.SignedIn, again, http.StatusOK)
	e.requireDone(e.SignedIn, revokeInvitation(invitationID), http.StatusNoContent)
}
