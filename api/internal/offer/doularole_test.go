package offer_test

import (
	"context"
	"database/sql"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/engagementkind"
	fixtures "doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	adminOnly   = "admin"
	inviteeUID  = "uid-invitee"
	membersPath = "/staff/"
	invitesPath = "/staff/invitations"
)

// newRosterFixture is newFixture with the roster's own routes mounted beside
// the Offers', and testAddress able to sign in and join.
func newRosterFixture(t *testing.T) fixture {
	t.Helper()
	f := newFixture(t)
	accounts := authntest.NewFakeAccountManager()
	accounts.Seed(inviteeUID, testAddress, true)
	srv, session := fixtures.ServeStaff(t, f.db, "uid-owner", func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		staffauth.Mount(g, ir, app, authntest.Verifier{UID: inviteeUID, Email: testAddress}, accounts, tasknudge.NoOpEnqueuer{}, neverSuppressed, objectstore.NewMemoryStore())
		offer.Mount(g, ir, app, f.enq)
	})
	f.srv, f.ownerSession = srv.URL, session
	return f
}

func neverSuppressed(context.Context, *sql.Tx, string) (bool, error) { return false, nil }

func (f fixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("exec: %v", err)
	}
}

func (f fixture) practiceURL(path string) string {
	return f.srv + "/api/practices/" + f.practiceID + path
}

func rolesBody(roles ...string) staffauth.UpdateMembershipRequest {
	return staffauth.UpdateMembershipRequest{Roles: roles, EmploymentType: contractorType}
}

func (f fixture) changeMember(t *testing.T, staffID string, roles ...string) response {
	t.Helper()
	return do(t, http.MethodPatch, f.practiceURL(membersPath+staffID+"/membership"), f.ownerSession, rolesBody(roles...))
}

func (f fixture) changeInvitation(t *testing.T, invitationID string, roles ...string) response {
	t.Helper()
	return do(t, http.MethodPatch, f.practiceURL(invitesPath+"/"+invitationID+"/membership"), f.ownerSession, rolesBody(roles...))
}

func (f fixture) invitationID(t *testing.T) string {
	t.Helper()
	return testdb.Scalar[string](t, f.db.Admin, `SELECT id::text FROM practice_invitations WHERE practice_id = $1 AND address = $2`, f.practiceID, testAddress)
}

// join accepts the emailed invitation and returns the new member's session.
func (f fixture) join(t *testing.T, token string) string {
	t.Helper()
	expectStatus(t, finish(t, reqtest.Do(t, http.MethodPost, f.srv+"/api/staff/accept-invite", //nolint:bodyclose // finish closes the body
		reqtest.Header("Authorization", "Bearer token"),
		reqtest.JSON(staffauth.AcceptInviteRequest{InviteToken: token, FirstName: "Renata", LastName: "Alvarez", WorkState: "NY"}))), http.StatusOK)
	return seedSessionFor(t, f.db, inviteeUID)
}

// noDoulaHoldsAnOpenOffer is the state #4124 rules out: an open Offer held
// by a Membership or a pending Invitation without the Doula role.
const noDoulaHoldsAnOpenOffer = `SELECT count(*) FROM engagement_offers o
	  JOIN engagements e ON e.id = o.engagement_id
	  LEFT JOIN practice_memberships m ON m.practice_id = e.practice_id AND m.staff_id = o.staff_id
	  LEFT JOIN practice_invitations i ON i.id = o.invitation_id AND i.status = 'pending'
	 WHERE offer_open_at(o.state, o.expires_at, now())
	   AND NOT COALESCE('doula' = ANY(m.roles), 'doula' = ANY(i.roles), false)`

func (f fixture) requireAgreement(t *testing.T) {
	t.Helper()
	if n := testdb.Scalar[int](t, f.db.Admin, noDoulaHoldsAnOpenOffer); n != 0 {
		t.Fatalf("open Offers held by somebody who is not a Doula = %d, want none", n)
	}
}

// footprint is everything a refused change could have moved.
func (f fixture) footprint(t *testing.T) string {
	t.Helper()
	return testdb.Scalar[string](t, f.db.Admin, `SELECT concat_ws(' | ',
		(SELECT string_agg(m::text, ';' ORDER BY m.staff_id) FROM practice_memberships m),
		(SELECT string_agg(i::text, ';' ORDER BY i.id) FROM practice_invitations i),
		(SELECT string_agg(o::text, ';' ORDER BY o.id) FROM engagement_offers o),
		(SELECT count(*) FROM activity), (SELECT count(*) FROM staff_invite_outbox))`)
}

// requireOpenOffers sends act, requires the 409 that names offerIDs in order
// with message and field, and requires that nothing moved.
func (f fixture) requireOpenOffers(t *testing.T, act func() response, message, field string, offerIDs ...string) {
	t.Helper()
	before := f.footprint(t)
	var got staffauth.OpenOfferResponse
	decode(t, act(), http.StatusConflict, &got)
	want := staffauth.OpenOfferResponse{Code: apierr.CodeOfferStillOpen, Message: message}
	if field != "" {
		want.Details = map[string]string{field: strings.TrimSuffix(message, ".")}
	}
	for _, id := range offerIDs {
		want.Conflict.Offers = append(want.Conflict.Offers, staffauth.OpenOffer{
			OfferID:        id,
			EngagementID:   testdb.Scalar[string](t, f.db.Admin, `SELECT engagement_id::text FROM engagement_offers WHERE id = $1`, id),
			EngagementKind: engagementkind.Birth,
			ClientName:     "Test Client",
		})
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("refusal = %+v, want %+v", got, want)
	}
	if after := f.footprint(t); after != before {
		t.Fatalf("a refused change moved something:\nbefore %s\nafter  %s", before, after)
	}
}

func (f fixture) removeMember(t *testing.T, staffID string) response {
	t.Helper()
	return do(t, http.MethodDelete, f.practiceURL(membersPath+staffID+"/membership"), f.ownerSession, nil)
}

func (f fixture) revoke(t *testing.T, invitationID string) response {
	t.Helper()
	return do(t, http.MethodPost, f.practiceURL(invitesPath+"/"+invitationID+"/revoke"), f.ownerSession, nil)
}

func (f fixture) inviteAgain(t *testing.T, roles ...string) response {
	t.Helper()
	return do(t, http.MethodPost, f.practiceURL(invitesPath), f.ownerSession,
		staffauth.InviteRequest{Email: testAddress, Roles: roles, EmploymentType: contractorType})
}

func (f fixture) offerTo(t *testing.T, body offer.CreateRequest) func() response {
	return func() response { return do(t, http.MethodPost, f.offersURL(), f.ownerSession, body) }
}

const (
	takeAwayRefused  = "Withdraw the open Offer before you take away the Doula role."
	takeAwaysRefused = "Withdraw the open Offers before you take away the Doula role."
	removeRefused    = "Withdraw the open Offer before you remove this Staff member."
	revokeRefused    = "Withdraw the open Offer before you revoke this invitation."
)

func TestDoulaRole_AnInvitationKeepsItWhileItsOfferIsOpen(t *testing.T) {
	f := newRosterFixture(t)
	offerID, token, _ := seedEmailOffer(t, f)
	invitationID := f.invitationID(t)

	f.requireOpenOffers(t, func() response { return f.changeInvitation(t, invitationID, adminOnly) }, takeAwayRefused, "roles", offerID)
	f.requireOpenOffers(t, func() response { return f.inviteAgain(t, adminOnly) }, takeAwayRefused, "roles", offerID)
	f.requireOpenOffers(t, func() response { return f.revoke(t, invitationID) }, revokeRefused, "", offerID)
	expectStatus(t, f.changeInvitation(t, invitationID, adminOnly, doulaRole), http.StatusOK)

	joined := f.join(t, token)
	f.requireAgreement(t)
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "accept"), joined, nil), http.StatusOK)
}

func TestDoulaRole_InvitingAgainWithItIsNotRefused(t *testing.T) {
	f := newRosterFixture(t)
	seedEmailOffer(t, f)
	expectStatus(t, f.inviteAgain(t, adminOnly, doulaRole), http.StatusOK)
	f.requireAgreement(t)
}

func TestDoulaRole_AMemberKeepsItWhileAnOfferIsOpen(t *testing.T) {
	f := newRosterFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))

	f.requireOpenOffers(t, func() response { return f.changeMember(t, f.doulaID, adminOnly) }, takeAwayRefused, "roles", offerID)
	f.requireOpenOffers(t, func() response { return f.removeMember(t, f.doulaID) }, removeRefused, "", offerID)
	expectStatus(t, f.changeMember(t, f.doulaID, adminOnly, doulaRole), http.StatusOK)
	f.requireAgreement(t)

	second := f
	_, second.engagementID = testdb.SeedEngagement(t, f.db, f.practiceID)
	secondID := second.makeOffer(t, offerBody(f.doulaID, 45000))
	f.requireOpenOffers(t, func() response { return f.changeMember(t, f.doulaID, adminOnly) }, takeAwaysRefused, "roles", offerID, secondID)

	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "withdraw"), f.ownerSession, nil), http.StatusOK)
	expectStatus(t, do(t, http.MethodPost, second.offerURL(secondID, "withdraw"), f.ownerSession, nil), http.StatusOK)
	expectStatus(t, f.removeMember(t, f.doulaID), http.StatusNoContent)
}

// closings are the ways an Offer stops being open, by the state it is left in.
var closings = map[string]func(t *testing.T, f fixture, offerID string){
	"withdrawn": func(t *testing.T, f fixture, offerID string) {
		expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "withdraw"), f.ownerSession, nil), http.StatusOK)
	},
	"superseded": func(t *testing.T, f fixture, _ string) {
		otherID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-doula-2", []string{doulaRole}, contractorType)
		other := f.makeOffer(t, offerBody(otherID, 45000))
		expectStatus(t, do(t, http.MethodPost, f.offerURL(other, "accept"), seedSessionFor(t, f.db, "uid-doula-2"), nil), http.StatusOK)
	},
	"expired": func(t *testing.T, f fixture, offerID string) {
		expireOffer(t, f.db, offerID)
		f.exec(t, `UPDATE engagement_offers SET state = 'expired', decided_at = expires_at, decided_by_kind = 'lapse' WHERE id = $1`, offerID)
	},
	"offered": func(t *testing.T, f fixture, offerID string) { expireOffer(t, f.db, offerID) },
}

func (f fixture) requireState(t *testing.T, offerID, want string) {
	t.Helper()
	if got, _ := offerState(t, f.db, offerID); got != want {
		t.Fatalf("state = %q, want %q", got, want)
	}
}

func TestDoulaRole_AClosedOfferDoesNotHoldAMember(t *testing.T) {
	cases := maps.Clone(closings)
	for state, act := range map[string]string{string(offer.StateAccepted): "accept", string(offer.StateDeclined): "decline"} {
		cases[state] = func(t *testing.T, f fixture, offerID string) {
			expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, act), f.doulaSession, nil), http.StatusOK)
		}
	}
	for state, closeOffer := range cases {
		t.Run(state, func(t *testing.T) {
			f := newRosterFixture(t)
			offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
			closeOffer(t, f, offerID)
			f.requireState(t, offerID, state)
			expectStatus(t, f.changeMember(t, f.doulaID, adminOnly), http.StatusOK)
			expectStatus(t, f.removeMember(t, f.doulaID), http.StatusNoContent)
		})
	}
}

func TestDoulaRole_AClosedOfferDoesNotHoldAnInvitation(t *testing.T) {
	cases := maps.Clone(closings)
	cases["declined"] = func(t *testing.T, f fixture, offerID string) {
		token, code := outboxCredentials(t, f.db, offerID)
		expectStatus(t, do(t, http.MethodPost, f.srv+"/api/offers/"+offerID+"/decline", "", offer.DeclineByTokenRequest{Token: token, Code: code}), http.StatusOK)
	}
	for state, closeOffer := range cases {
		t.Run(state, func(t *testing.T) {
			f := newRosterFixture(t)
			offerID, _, _ := seedEmailOffer(t, f)
			invitationID := f.invitationID(t)
			closeOffer(t, f, offerID)
			f.requireState(t, offerID, state)
			expectStatus(t, f.changeInvitation(t, invitationID, adminOnly), http.StatusOK)
			expectStatus(t, f.inviteAgain(t, adminOnly), http.StatusOK)
			expectStatus(t, f.revoke(t, invitationID), http.StatusNoContent)
		})
	}
}

// TestDoulaRole_AcceptingNeedsIt starts from the disagreement a change can no
// longer make, which a row written before #4124 may still hold: the Offer
// cannot be accepted, the roles can be edited, and it can be declined.
func TestDoulaRole_AcceptingNeedsIt(t *testing.T) {
	f := newRosterFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	f.exec(t, `UPDATE practice_memberships SET roles = '{admin}' WHERE staff_id = $1`, f.doulaID)
	accept := func() response {
		return do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil)
	}

	before := f.footprint(t)
	refused := accept()
	expectStatus(t, refused, http.StatusConflict)
	if got := decodeRefusal(t, refused); got.Code != apierr.CodeDoulaRoleRequired || got.Message != offer.MsgDoulaRoleRequired {
		t.Fatalf("refusal = %+v, want %s %q", got, apierr.CodeDoulaRoleRequired, offer.MsgDoulaRoleRequired)
	}
	if after := f.footprint(t); after != before {
		t.Fatalf("a refused acceptance moved something:\nbefore %s\nafter  %s", before, after)
	}

	expectStatus(t, f.changeMember(t, f.doulaID, adminOnly), http.StatusOK)
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession, nil), http.StatusOK)
	closed := accept()
	expectStatus(t, closed, http.StatusConflict)
	if got := decodeRefusal(t, closed); got.Code != apierr.CodeConflict {
		t.Fatalf("a declined Offer's refusal = %+v, want %s", got, apierr.CodeConflict)
	}
}

// inTurn sends first and second at once, in that order: both wait for the
// row hold locks, and Postgres lets them have it in the order they came.
func (f fixture) inTurn(t *testing.T, hold, id string, acts ...func() response) []int {
	t.Helper()
	f.db.OptOutOfOneConnectionPool("the acts overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := f.db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	// jscpd:ignore-end
	if _, err := held.ExecContext(t.Context(), hold, id); err != nil {
		t.Fatalf("hold the row: %v", err)
	}
	answers := make([]chan int, len(acts))
	for i, act := range acts {
		answers[i] = make(chan int, 1)
		go func() {
			defer close(answers[i])
			answers[i] <- act().status
		}()
		awaitLockWaiters(t, f.db, i+1)
	}
	if err := held.Rollback(); err != nil {
		t.Fatalf("let the row go: %v", err)
	}
	statuses := make([]int, len(acts))
	for i := range answers {
		statuses[i] = <-answers[i]
	}
	return statuses
}

func requireStatuses(t *testing.T, got []int, want ...int) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("statuses = %v, want %v", got, want)
	}
}

func TestDoulaRole_AnOverlapWithAMemberLeavesNoDisagreement(t *testing.T) {
	const hold = `SELECT 1 FROM practice_memberships WHERE staff_id = $1 FOR UPDATE`
	for name, loses := range map[string]struct {
		act  func(t *testing.T, f fixture) response
		done int
		send int
	}{
		"the role is taken away": {func(t *testing.T, f fixture) response { return f.changeMember(t, f.doulaID, adminOnly) }, http.StatusOK, http.StatusBadRequest},
		"the member is removed":  {func(t *testing.T, f fixture) response { return f.removeMember(t, f.doulaID) }, http.StatusNoContent, http.StatusBadRequest},
	} {
		t.Run(name, func(t *testing.T) {
			t.Run("after the Offer is sent", func(t *testing.T) {
				f := newRosterFixture(t)
				requireStatuses(t, f.inTurn(t, hold, f.doulaID, f.offerTo(t, offerBody(f.doulaID, 45000)), func() response { return loses.act(t, f) }),
					http.StatusCreated, http.StatusConflict)
				f.requireAgreement(t)
			})
			t.Run("before the Offer is sent", func(t *testing.T) {
				f := newRosterFixture(t)
				requireStatuses(t, f.inTurn(t, hold, f.doulaID, func() response { return loses.act(t, f) }, f.offerTo(t, offerBody(f.doulaID, 45000))),
					loses.done, loses.send)
				f.requireAgreement(t)
			})
			t.Run("after the Offer is accepted", func(t *testing.T) {
				f := newRosterFixture(t)
				offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
				accept := func() response {
					return do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil)
				}
				requireStatuses(t, f.inTurn(t, hold, f.doulaID, accept, func() response { return loses.act(t, f) }), http.StatusOK, loses.done)
			})
			t.Run("before the Offer is accepted", func(t *testing.T) {
				f := newRosterFixture(t)
				offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
				accept := func() response {
					return do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil)
				}
				requireStatuses(t, f.inTurn(t, hold, f.doulaID, func() response { return loses.act(t, f) }, accept), http.StatusConflict, http.StatusOK)
			})
		})
	}
}

func TestAcceptHandler_WaitsForARemoval(t *testing.T) {
	f := newRosterFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	expireOffer(t, f.db, offerID)
	requireStatuses(t, f.inTurn(t, `SELECT 1 FROM practice_memberships WHERE staff_id = $1 FOR UPDATE`, f.doulaID,
		func() response { return f.removeMember(t, f.doulaID) },
		func() response {
			return do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil)
		}), http.StatusNoContent, http.StatusConflict)
}

// An Offer sent to an invited address writes the Doula role onto the
// Invitation, so whichever comes second settles it.
func TestDoulaRole_AnOverlapWithAnInvitationLeavesNoDisagreement(t *testing.T) {
	const hold = `SELECT 1 FROM practice_invitations WHERE id = $1 FOR UPDATE`
	fee := int64(45000)
	for name, loses := range map[string]struct {
		act  func(t *testing.T, f fixture, invitationID string) response
		done int
	}{
		"the role is taken away": {func(t *testing.T, f fixture, id string) response { return f.changeInvitation(t, id, adminOnly) }, http.StatusOK},
		"invited again without":  {func(t *testing.T, f fixture, _ string) response { return f.inviteAgain(t, adminOnly) }, http.StatusOK},
		"revoked":                {func(t *testing.T, f fixture, id string) response { return f.revoke(t, id) }, http.StatusNoContent},
	} {
		t.Run(name, func(t *testing.T) {
			for _, sentFirst := range []bool{true, false} {
				t.Run(fmt.Sprintf("sent first %t", sentFirst), func(t *testing.T) {
					f := newRosterFixture(t)
					expectStatus(t, f.inviteAgain(t, doulaRole), http.StatusCreated)
					invitationID := f.invitationID(t)
					send := f.offerTo(t, emailOfferBody(testAddress, &fee))
					lose := func() response { return loses.act(t, f, invitationID) }
					if sentFirst {
						requireStatuses(t, f.inTurn(t, hold, invitationID, send, lose), http.StatusCreated, http.StatusConflict)
					} else {
						requireStatuses(t, f.inTurn(t, hold, invitationID, lose, send), loses.done, http.StatusCreated)
					}
					f.requireAgreement(t)
				})
			}
		})
	}
}
