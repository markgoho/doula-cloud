package offer_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/testdb"
)

const declineReason = "I am at another birth that week"

// practiceSideOffer is offerID as the Practice-side list serves it.
func practiceSideOffer(t *testing.T, f fixture, session, offerID string) offer.Summary {
	t.Helper()
	var listed offer.ListResponse
	decode(t, do(t, http.MethodGet, f.offersURL(), session, nil), http.StatusOK, &listed)
	for _, o := range listed.Items {
		if o.OfferID == offerID {
			return o
		}
	}
	t.Fatalf("offer %s is not on the list", offerID)
	return offer.Summary{}
}

func TestDeclineHandler_KeepsTheReasonForAnOwnerAndAnAdminAlone(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession,
		offer.DeclineRequest{Reason: "  " + declineReason + "\n"}), http.StatusOK)

	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{adminRole}, employeeType)
	for name, session := range map[string]string{"owner": f.ownerSession, "admin": seedSessionFor(t, f.db, "uid-admin")} {
		got := practiceSideOffer(t, f, session, offerID)
		if got.DeclineReason != declineReason || got.TargetStaffID != f.doulaID {
			t.Errorf("%s reads %+v, want the trimmed reason and who was asked", name, got)
		}
	}

	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-employee", []string{doulaRole}, employeeType)
	expectStatus(t, do(t, http.MethodGet, f.offersURL(), seedSessionFor(t, f.db, "uid-employee"), nil), http.StatusForbidden)
	expectStatus(t, do(t, http.MethodGet, f.offersURL(), f.doulaSession, nil), http.StatusForbidden)

	var inbox offer.ListResponse
	decode(t, do(t, http.MethodGet, f.srv+"/api/practices/"+f.practiceID+"/offers", f.doulaSession, nil), http.StatusOK, &inbox)
	if got := inbox.Items[0]; got.DeclineReason != "" || got.TargetStaffID != "" {
		t.Errorf("inbox reads %+v, want neither field", got)
	}
}

func TestDeclineHandler_ARepeatKeepsTheFirstReason(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	declineURL := f.offerURL(offerID, "decline")
	expectStatus(t, do(t, http.MethodPost, declineURL, f.doulaSession, offer.DeclineRequest{Reason: declineReason}), http.StatusOK)
	expectStatus(t, do(t, http.MethodPost, declineURL, f.doulaSession, offer.DeclineRequest{Reason: "Another"}), http.StatusOK)

	if got := practiceSideOffer(t, f, f.ownerSession, offerID).DeclineReason; got != declineReason {
		t.Fatalf("reason = %q, want the first one", got)
	}
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM activity WHERE action = $1`, string(activity.ActionOfferDeclined)); n != 1 {
		t.Fatalf("declined entries = %d, want 1", n)
	}
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM activity WHERE diff::text LIKE '%' || $1 || '%'`, declineReason); n != 0 {
		t.Fatalf("entries holding the reason = %d, want 0: an entry outlives an erasure", n)
	}
}

func TestDeclineHandler_RefusesAReasonOverTheLimitAndDeclinesNothing(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	declineURL := f.offerURL(offerID, "decline")

	var refused apierr.APIError
	decode(t, do(t, http.MethodPost, declineURL, f.doulaSession,
		offer.DeclineRequest{Reason: strings.Repeat("é", offer.MaxDeclineReasonRunes+1)}), http.StatusBadRequest, &refused)
	if refused.Details["reason"] != "Use 500 characters or fewer for the reason" {
		t.Fatalf("refusal = %+v, want it against the reason", refused)
	}
	expectStatus(t, do(t, http.MethodPost, declineURL, f.doulaSession, "not an object"), http.StatusBadRequest)
	if state, _ := offerState(t, f.db, offerID); state != stateOffered {
		t.Fatalf("state = %q, want still offered", state)
	}

	longest := strings.Repeat("é", offer.MaxDeclineReasonRunes)
	expectStatus(t, do(t, http.MethodPost, declineURL, f.doulaSession, offer.DeclineRequest{Reason: longest}), http.StatusOK)
	if got := practiceSideOffer(t, f, f.ownerSession, offerID).DeclineReason; got != longest {
		t.Fatalf("reason = %d bytes, want all %d", len(got), len(longest))
	}
}

func TestDeclineHandler_ABlankReasonIsNone(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession, offer.DeclineRequest{Reason: " \n "}), http.StatusOK)
	if got := practiceSideOffer(t, f, f.ownerSession, offerID); got.State != stateDeclined || got.DeclineReason != "" {
		t.Fatalf("offer = %+v, want declined with no reason", got)
	}
}

func TestDeclineHandler_AnErasedClientsOfferKeepsNoReason(t *testing.T) {
	f := newFixture(t)
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE engagement_offers SET client_first_initial = NULL, client_area = NULL, due_date = NULL WHERE id = $1`, offerID); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession, offer.DeclineRequest{Reason: declineReason}), http.StatusOK)
	if got := practiceSideOffer(t, f, f.ownerSession, offerID); got.State != stateDeclined || got.DeclineReason != "" {
		t.Fatalf("offer = %+v, want declined with no reason", got)
	}
}

func TestDeclineByTokenHandler_KeepsTheReason(t *testing.T) {
	f := newFixture(t)
	offerID, token, code := seedEmailOffer(t, f)
	declineURL := f.srv + "/api/offers/" + offerID + "/decline"

	expectStatus(t, do(t, http.MethodPost, declineURL, "",
		offer.DeclineByTokenRequest{Token: token, Code: "000000", Reason: strings.Repeat("a", offer.MaxDeclineReasonRunes+1)}), http.StatusBadRequest)
	if n := testdb.Scalar[int](t, f.db.Admin, `SELECT access_code_attempts FROM engagement_offers WHERE id = $1`, offerID); n != 0 {
		t.Fatalf("attempts = %d, want a refused reason to spend none", n)
	}

	expectStatus(t, do(t, http.MethodPost, declineURL, "",
		offer.DeclineByTokenRequest{Token: token, Code: code, Reason: declineReason}), http.StatusOK)
	got := practiceSideOffer(t, f, f.ownerSession, offerID)
	if got.DeclineReason != declineReason || got.TargetStaffID != "" {
		t.Fatalf("offer = %+v, want the reason and no staff id", got)
	}
}
