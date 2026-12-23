package offer_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/testdb"
)

func (f fixture) deletingLogin(t *testing.T, session string) func() response {
	return func() response { return do(t, http.MethodDelete, f.srv+"/api/staff/account", session, nil) }
}

func withdrawals(t *testing.T, f fixture, offerID string) []string {
	t.Helper()
	return testdb.Column[string](t, f.db.Admin, `SELECT actor_staff_id || ' ' || (diff->>'reason') FROM activity
		  WHERE practice_id = $1 AND action = 'offer_withdrawn' AND diff->>'offerId' = $2`, f.practiceID, offerID)
}

// TestDeleteLogin_WithdrawsTheOpenOffers: nobody is left to answer an Offer to
// a deleted login, so each open one is withdrawn by the person who left, with
// a record at the Practice it is at. One that had run out expires, and one
// already answered keeps its answer.
func TestDeleteLogin_WithdrawsTheOpenOffers(t *testing.T) {
	f := newRosterFixture(t)
	open := f.makeOffer(t, offerBody(f.doulaID, 45000))
	on := func() fixture {
		other := f
		_, other.engagementID = testdb.SeedEngagement(t, f.db, f.practiceID)
		return other
	}
	lapsedAt, declinedAt := on(), on()
	lapsed := lapsedAt.makeOffer(t, offerBody(f.doulaID, 45000))
	expireOffer(t, f.db, lapsed)
	declined := declinedAt.makeOffer(t, offerBody(f.doulaID, 45000))
	expectStatus(t, do(t, http.MethodPost, f.offerURL(declined, "decline"), f.doulaSession, nil), http.StatusOK)

	elsewhere := f
	elsewhere.practiceID = testdb.SeedPractice(t, f.db, "Second Practice")
	testdb.SeedStaffAtPractice(t, f.db, elsewhere.practiceID, "uid-second-owner", []string{ownerRole}, employeeType)
	f.exec(t, `INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, '{doula}', 'contractor')`, elsewhere.practiceID, f.doulaID)
	elsewhere.ownerSession = seedSessionFor(t, f.db, "uid-second-owner")
	_, elsewhere.engagementID = testdb.SeedEngagement(t, f.db, elsewhere.practiceID)
	there := elsewhere.makeOffer(t, offerBody(f.doulaID, 45000))

	expectStatus(t, f.deletingLogin(t, f.doulaSession)(), http.StatusNoContent)

	for at, offerID := range map[*fixture]string{&f: open, &elsewhere: there} {
		if d := readDecision(t, f.db, offerID); d.state != stateWithdrawn || d.kind == nil || *d.kind != string(offer.DecidedByStaff) || d.decidedBy == nil || *d.decidedBy != f.doulaID {
			t.Fatalf("open Offer = %+v, want withdrawn by the person who left", d)
		}
		if got := withdrawals(t, *at, offerID); len(got) != 1 || got[0] != f.doulaID+" login_deleted" {
			t.Fatalf("withdrawals recorded = %v, want one by the person who left, with the reason", got)
		}
	}
	wantLapsed(t, readDecision(t, f.db, lapsed))
	f.requireState(t, declined, string(offer.StateDeclined))
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM activity WHERE action = 'offer_withdrawn'`); n != 2 {
		t.Fatalf("withdrawals recorded = %d, want one for each Offer that was open", n)
	}
	f.requireAgreement(t)
}

// TestDeleteLogin_LeavesTheOfferOnAnInvitation: an Offer riding a pending
// Invitation is to an email address. The person who holds the address has
// deleted a login at another Practice, and can still join and answer.
func TestDeleteLogin_LeavesTheOfferOnAnInvitation(t *testing.T) {
	f := newRosterFixture(t)
	f.exec(t, `UPDATE staff SET email = $2 WHERE id = $1`, f.doulaID, testAddress)
	elsewhere := f
	elsewhere.practiceID = testdb.SeedPractice(t, f.db, "Second Practice")
	testdb.SeedStaffAtPractice(t, f.db, elsewhere.practiceID, "uid-second-owner", []string{ownerRole}, employeeType)
	elsewhere.ownerSession = seedSessionFor(t, f.db, "uid-second-owner")
	_, elsewhere.engagementID = testdb.SeedEngagement(t, f.db, elsewhere.practiceID)
	offerID, token, _ := seedEmailOffer(t, elsewhere)

	expectStatus(t, f.deletingLogin(t, f.doulaSession)(), http.StatusNoContent)

	f.requireState(t, offerID, string(offer.StateOffered))
	joined := elsewhere.join(t, token)
	expectStatus(t, do(t, http.MethodPost, elsewhere.offerURL(offerID, "accept"), joined, nil), http.StatusOK)
}

// TestDeleteLogin_OverlapsAnOffer: whichever comes second is settled on what
// the first left, and no Offer is left open to nobody.
func TestDeleteLogin_OverlapsAnOffer(t *testing.T) {
	const hold = `SELECT 1 FROM practice_memberships WHERE staff_id = $1 FOR UPDATE`

	t.Run("sent first", func(t *testing.T) {
		f := newRosterFixture(t)
		requireStatuses(t, f.inTurn(t, hold, f.doulaID, f.offerTo(t, offerBody(f.doulaID, 45000)), f.deletingLogin(t, f.doulaSession)),
			http.StatusCreated, http.StatusNoContent)
		f.requireAgreement(t)
	})
	t.Run("sent second", func(t *testing.T) {
		f := newRosterFixture(t)
		requireStatuses(t, f.inTurn(t, hold, f.doulaID, f.deletingLogin(t, f.doulaSession), f.offerTo(t, offerBody(f.doulaID, 45000))),
			http.StatusNoContent, http.StatusBadRequest)
		f.requireAgreement(t)
	})
	t.Run("accepted first", func(t *testing.T) {
		f := newRosterFixture(t)
		offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
		requireStatuses(t, f.inTurn(t, hold, f.doulaID, f.accepting(t, offerID), f.deletingLogin(t, f.doulaSession)),
			http.StatusOK, http.StatusNoContent)
		f.requireState(t, offerID, string(offer.StateAccepted))
	})
}
