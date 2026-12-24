package offer_test

import (
	"database/sql"
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
	fixtures "doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const doulaName = "Test Staff uid-doula"

// careFixture is a roster fixture beside a second server for the Clients list
// and the Engagement's own routes.
type careFixture struct {
	fixture
	care string
}

func newCareFixture(t *testing.T) careFixture {
	t.Helper()
	f := newRosterFixture(t)
	srv, _ := fixtures.ServeStaff(t, f.db, "uid-owner", func(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
		engagement.Mount(g, ir)
		client.Mount(g, ir)
	})
	return careFixture{fixture: f, care: srv.URL + "/api/practices/" + f.practiceID}
}

func (f careFixture) attention(t *testing.T, session string) string {
	t.Helper()
	var list client.ListResponse
	decode(t, do(t, http.MethodGet, f.care+"/clients?all=true", session, nil), http.StatusOK, &list)
	if len(list.Items) != 1 {
		t.Fatalf("clients = %+v, want one", list.Items)
	}
	return string(list.Items[0].Attention)
}

func (f careFixture) needsYou(t *testing.T) int {
	t.Helper()
	var list client.ListResponse
	decode(t, do(t, http.MethodGet, f.care+"/clients?needs=true", f.ownerSession, nil), http.StatusOK, &list)
	return len(list.Items)
}

// requireNoDoula is the one definition as a person meets it: the Overview's
// line, the Clients list's flag and "Needs you" say the same.
func (f careFixture) requireNoDoula(t *testing.T, reason offer.NoDoulaReason, name string) {
	t.Helper()
	got := f.declined(t, f.ownerSession).Items
	if len(got) != 1 || got[0].EngagementID != f.engagementID || got[0].Reason != reason || got[0].Name != name || got[0].At.IsZero() {
		t.Fatalf("items = %+v, want one: %s %q", got, reason, name)
	}
	if a, n := f.attention(t, f.ownerSession), f.needsYou(t); a != string(client.AttentionNoDoula) || n != 1 {
		t.Fatalf("attention = %q and needs you = %d, want no-doula and 1", a, n)
	}
}

func (f careFixture) requireHeld(t *testing.T) {
	t.Helper()
	if got := f.declined(t, f.ownerSession).Items; len(got) != 0 {
		t.Fatalf("items = %+v, want none", got)
	}
	if a, n := f.attention(t, f.ownerSession), f.needsYou(t); a != "" || n != 0 {
		t.Fatalf("attention = %q and needs you = %d, want neither", a, n)
	}
}

func (f careFixture) attached(t *testing.T) {
	t.Helper()
	expectStatus(t, f.accepting(t, f.makeOffer(t, offerBody(f.doulaID, 45000)))(), http.StatusOK)
	f.requireHeld(t)
}

func (f careFixture) setStatus(t *testing.T, body map[string]string) {
	t.Helper()
	expectStatus(t, do(t, http.MethodPatch, f.care+"/engagements/"+f.engagementID+"/status", f.ownerSession, body), http.StatusOK)
}

func (f careFixture) completeAndReopen(t *testing.T) {
	t.Helper()
	testdb.SeedBirthOutcome(t, f.db, f.engagementID)
	f.setStatus(t, completeStatusBody)
	if got := f.declined(t, f.ownerSession).Items; len(got) != 0 {
		t.Fatalf("items = %+v, want no completed care", got)
	}
	f.setStatus(t, map[string]string{"status": string(engagement.StatusActive)})
}

// TestNoDoula_EveryCause leaves care without a Doula each way a person can,
// through the routes that do it.
func TestNoDoula_EveryCause(t *testing.T) {
	for name, c := range map[string]struct {
		leave  func(t *testing.T, f careFixture)
		reason offer.NoDoulaReason
		who    string
	}{
		"nobody was asked": {func(*testing.T, careFixture) {}, offer.ReasonNotOffered, ""},
		"the Offer was declined": {func(t *testing.T, f careFixture) { f.declineOne(t) },
			offer.ReasonDeclined, doulaName},
		"the Offer was declined from the email": {func(t *testing.T, f careFixture) {
			offerID, token, code := seedEmailOffer(t, f.fixture)
			expectStatus(t, do(t, http.MethodPost, f.srv+"/api/offers/"+offerID+"/decline", "", offer.DeclineByTokenRequest{Token: token, Code: code}), http.StatusOK)
		}, offer.ReasonDeclined, testAddress},
		"the Offer expired": {func(t *testing.T, f careFixture) {
			expireOffer(t, f.db, f.makeOffer(t, offerBody(f.doulaID, 45000)))
		}, offer.ReasonOfferExpired, doulaName},
		"the Offer was withdrawn": {func(t *testing.T, f careFixture) {
			expectStatus(t, do(t, http.MethodPost, f.offerURL(f.makeOffer(t, offerBody(f.doulaID, 45000)), "withdraw"), f.ownerSession, nil), http.StatusOK)
		}, offer.ReasonOfferWithdrawn, doulaName},
		"the Doula was taken off": {func(t *testing.T, f careFixture) {
			f.attached(t)
			expectStatus(t, do(t, http.MethodDelete, f.care+"/engagements/"+f.engagementID+"/attachments/"+f.doulaID, f.ownerSession, nil), http.StatusOK)
		}, offer.ReasonTakenOff, doulaName},
		"the Doula was removed from the Practice": {func(t *testing.T, f careFixture) {
			f.attached(t)
			expectStatus(t, f.removeMember(t, f.doulaID), http.StatusNoContent)
		}, offer.ReasonStaffRemoved, doulaName},
		"the Doula deleted their login": {func(t *testing.T, f careFixture) {
			f.attached(t)
			expectStatus(t, f.deletingLogin(t, f.doulaSession)(), http.StatusNoContent)
		}, offer.ReasonLoginDeleted, ""},
		"a login deletion withdrew the Offer": {func(t *testing.T, f careFixture) {
			f.makeOffer(t, offerBody(f.doulaID, 45000))
			f.requireHeld(t)
			expectStatus(t, f.deletingLogin(t, f.doulaSession)(), http.StatusNoContent)
		}, offer.ReasonLoginDeleted, ""},
		"a Doula who declined then deleted their login": {func(t *testing.T, f careFixture) {
			f.declineOne(t)
			expectStatus(t, f.deletingLogin(t, f.doulaSession)(), http.StatusNoContent)
		}, offer.ReasonDeclined, activity.DepartedStaffName},
		"completed care was reopened": {func(t *testing.T, f careFixture) {
			f.attached(t)
			f.completeAndReopen(t)
		}, offer.ReasonCareReopened, ""},
		"care completed over an open Offer was reopened": {func(t *testing.T, f careFixture) {
			f.makeOffer(t, offerBody(f.doulaID, 45000))
			f.completeAndReopen(t)
		}, offer.ReasonCareReopened, ""},
	} {
		t.Run(name, func(t *testing.T) {
			f := newCareFixture(t)
			c.leave(t, f)
			f.requireNoDoula(t, c.reason, c.who)
		})
	}
}

// TestNoDoula_TheNewestCauseIsTheOneNamed: an Engagement is listed once,
// however many Doulas said no.
func TestNoDoula_TheNewestCauseIsTheOneNamed(t *testing.T) {
	f := newCareFixture(t)
	f.declineOne(t)
	f.declineOne(t)
	f.attached(t)
	expectStatus(t, f.removeMember(t, f.doulaID), http.StatusNoContent)
	f.requireNoDoula(t, offer.ReasonStaffRemoved, doulaName)
}

func TestNoDoula_HeldCareIsNotListed(t *testing.T) {
	for name, hold := range map[string]func(t *testing.T, f careFixture){
		"an Offer is open": func(t *testing.T, f careFixture) { f.makeOffer(t, offerBody(f.doulaID, 45000)) },
		"a Doula said yes and nobody is booked": func(t *testing.T, f careFixture) {
			f.act(t, f.doulaSession, f.makeOffer(t, pickBody(f.doulaID, dayFromNow(4))), stateAvailable, http.StatusOK)
		},
		"the Doula role was taken away and the Doula is still on it": func(t *testing.T, f careFixture) {
			f.attached(t)
			expectStatus(t, f.changeMember(t, f.doulaID, adminOnly), http.StatusOK)
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := newCareFixture(t)
			hold(t, f)
			f.requireHeld(t)
		})
	}
}

func TestNoDoula_AnErasedClientIsNotListed(t *testing.T) {
	f := newCareFixture(t)
	fixtures.EraseClient(t, f.db, testdb.Scalar[string](t, f.db.Admin, `SELECT client_id FROM engagements WHERE id = $1`, f.engagementID))
	if got := f.declined(t, f.ownerSession).Items; len(got) != 0 {
		t.Fatalf("items = %+v, want none", got)
	}
}

// TestNoDoula_GivesADoulaNoNewReach: care with no Doula is out of a
// contractor's list, and an employed Doula, who reads every Client, still
// cannot read the Overview's list.
func TestNoDoula_GivesADoulaNoNewReach(t *testing.T) {
	f := newCareFixture(t)
	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-employee", []string{doulaRole}, employeeType)
	employee := seedSessionFor(t, f.db, "uid-employee")

	var list client.ListResponse
	decode(t, do(t, http.MethodGet, f.care+"/clients?all=true", f.doulaSession, nil), http.StatusOK, &list)
	if len(list.Items) != 0 {
		t.Fatalf("a contractor's clients = %+v, want none", list.Items)
	}
	expectStatus(t, do(t, http.MethodGet, f.declinedURL(), f.doulaSession, nil), http.StatusForbidden)
	expectStatus(t, do(t, http.MethodGet, f.declinedURL(), employee, nil), http.StatusForbidden)
}
