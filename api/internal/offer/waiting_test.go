package offer_test

import (
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/testdb"
)

func (f fixture) waitingURL() string {
	return f.srv + "/api/practices/" + f.practiceID + "/offers-waiting"
}

func (f fixture) waiting(t *testing.T, cursor string) offer.WaitingResponse {
	t.Helper()
	var page offer.WaitingResponse
	decode(t, do(t, http.MethodGet, f.waitingURL()+"?cursor="+url.QueryEscape(cursor), f.ownerSession, nil), http.StatusOK, &page)
	return page
}

func (f fixture) unanswered(t *testing.T) offer.NoDoulaResponse {
	t.Helper()
	var page offer.NoDoulaResponse
	decode(t, do(t, http.MethodGet, f.declinedURL()+"?offered=true", f.ownerSession, nil), http.StatusOK, &page)
	return page
}

func workIDs(page offer.WaitingResponse) []string {
	got := []string{}
	for _, item := range page.Items {
		got = append(got, item.EngagementID)
	}
	return got
}

// asked writes one open Offer on engagementID running out after expiresIn, to
// staffID or, when that is empty, to an address.
func (f fixture) asked(t *testing.T, engagementID, staffID string, expiresIn time.Duration) string {
	t.Helper()
	var staff, invitation any
	if staffID != "" {
		staff = staffID
	} else {
		invitation = testdb.Scalar[string](t, f.db.Admin,
			`INSERT INTO practice_invitations (practice_id, address, roles, employment_type, token_digest, invited_by, expires_at)
			 VALUES ($1, $2, '{doula}', 'contractor', $3, $4, now() + interval '7 days') RETURNING id`,
			f.practiceID, testAddress, engagementID, f.ownerID)
	}
	return testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO engagement_offers (engagement_id, staff_id, invitation_id, employment_type, amount_cents,
		                                client_first_initial, client_area, due_date, offered_by, expires_at)
		 VALUES ($1, $2, $3, 'contractor', 45000, 'R', 'North side', '2027-01-01', $4, $5) RETURNING id`,
		engagementID, staff, invitation, f.ownerID, time.Now().Add(expiresIn))
}

func TestWaitingHandler_OneRowForEachPieceOfWorkSoonestFirst(t *testing.T) {
	f := newFixture(t)
	other := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-second", []string{doulaRole}, employeeType)
	_, later := testdb.SeedEngagement(t, f.db, f.practiceID)
	_, sooner := testdb.SeedEngagement(t, f.db, f.practiceID)
	second := f.asked(t, later, other, 48*time.Hour)
	first := f.asked(t, later, "", 24*time.Hour)
	only := f.asked(t, sooner, f.doulaID, time.Hour)
	f.asked(t, f.engagementID, f.doulaID, -time.Hour)
	f.seedOffer(t, offer.StateDeclined, time.Hour, time.Hour)
	f.seedOffer(t, offer.StateAccepted, time.Hour, time.Hour)
	f.seedOffer(t, offer.StateAvailable, time.Hour, 0)

	page := f.waiting(t, "")

	if got, want := workIDs(page), []string{sooner, later}; !slices.Equal(got, want) {
		t.Fatalf("work = %v, want %v", got, want)
	}
	one := page.Items[0].Offers
	if len(one) != 1 || one[0].OfferID != only || one[0].StaffID != f.doulaID || one[0].Name == "" || one[0].ExpiresAt.IsZero() {
		t.Fatalf("offers of the sooner work = %+v", one)
	}
	two := page.Items[1].Offers
	if len(two) != 2 || two[0].OfferID != first || two[1].OfferID != second {
		t.Fatalf("offers of the later work = %+v, want %s then %s", two, first, second)
	}
	if two[0].StaffID != "" || two[0].Name != testAddress {
		t.Fatalf("an Offer to an address = %+v", two[0])
	}
	if page.Items[0].ClientName == "" || page.Items[0].Kind == "" || page.HasMore {
		t.Fatalf("page = %+v", page)
	}
}

func TestWaitingHandler_CarriesTheFamilysDay(t *testing.T) {
	f := newFixture(t)
	body := offerBody(f.doulaID, 45000)
	body.GetsWork = offer.GetsWorkFamilyPick
	body.FamilyDecidesBy = time.Now().AddDate(0, 0, 3).Format(time.DateOnly)
	f.makeOffer(t, body)

	got := f.waiting(t, "").Items[0].Offers[0]

	if got.FamilyDecidesBy != body.FamilyDecidesBy {
		t.Fatalf("familyDecidesBy = %q, want %q", got.FamilyDecidesBy, body.FamilyDecidesBy)
	}
}

func TestWaitingHandler_PagesByWorkWithoutSplittingIt(t *testing.T) {
	f := newFixture(t)
	other := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-second", []string{doulaRole}, employeeType)
	for i := range 31 {
		_, engagementID := testdb.SeedEngagement(t, f.db, f.practiceID)
		step := time.Duration(i) * time.Minute
		f.asked(t, engagementID, f.doulaID, time.Hour+step)
		f.asked(t, engagementID, other, 72*time.Hour-step)
	}

	first := f.waiting(t, "")
	if len(first.Items) != 30 || !first.HasMore {
		t.Fatalf("first page = %d, hasMore %v", len(first.Items), first.HasMore)
	}
	last := first.Items[29]
	at, err := pagecursor.Decode(*first.NextCursor)
	if err != nil {
		t.Fatalf("cursor: %v", err)
	}
	if !at.At.Equal(last.Offers[0].ExpiresAt) || at.ID != last.EngagementID {
		t.Fatalf("cursor holds %v %s, want %v %s", at.At, at.ID, last.Offers[0].ExpiresAt, last.EngagementID)
	}

	second := f.waiting(t, *first.NextCursor)
	if len(second.Items) != 1 || len(second.Items[0].Offers) != 2 || second.HasMore ||
		slices.Contains(workIDs(first), second.Items[0].EngagementID) {
		t.Fatalf("second page = %+v", second)
	}
}

func TestWaitingHandler_IsReadByAnOwnerOrAnAdminAlone(t *testing.T) {
	f := newFixture(t)
	for uid, role := range map[string]string{"uid-admin": adminRole, "uid-employed": doulaRole} {
		testdb.SeedStaffAtPractice(t, f.db, f.practiceID, uid, []string{role}, employeeType)
	}

	for _, who := range []struct {
		session string
		want    int
	}{
		{f.ownerSession, http.StatusOK},
		{seedSessionFor(t, f.db, "uid-admin"), http.StatusOK},
		{seedSessionFor(t, f.db, "uid-employed"), http.StatusForbidden},
		// The fixture's Doula is a contractor.
		{f.doulaSession, http.StatusForbidden},
	} {
		expectStatus(t, do(t, http.MethodGet, f.waitingURL(), who.session, nil), who.want)
		expectStatus(t, do(t, http.MethodGet, f.declinedURL()+"?offered=true", who.session, nil), who.want)
	}
}

func TestWaitingHandler_RefusesABadCursor(t *testing.T) {
	f := newFixture(t)
	expectStatus(t, do(t, http.MethodGet, f.waitingURL()+"?cursor=nonsense", f.ownerSession, nil), http.StatusBadRequest)
}

func TestNoDoulaHandler_NarrowedToOfferedWorkIsTheOffersThatClosed(t *testing.T) {
	f := newFixture(t)
	_, postpartum := testdb.SeedEngagement(t, f.db, f.practiceID)
	f.exec(t, `UPDATE engagements SET kind = 'postpartum', due_date = NULL WHERE id = $1`, postpartum)
	f.asked(t, postpartum, f.doulaID, -time.Hour)
	_, withdrawn := testdb.SeedEngagement(t, f.db, f.practiceID)
	offerID := f.asked(t, withdrawn, "", time.Hour)
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "withdraw"), f.ownerSession, nil), http.StatusOK)

	got := f.unanswered(t).Items

	// The fixture's own Engagement was never offered, so it is not here.
	if len(got) != 2 {
		t.Fatalf("no answer = %+v, want the two that were offered", got)
	}
	byID := map[string]offer.NoDoula{got[0].EngagementID: got[0], got[1].EngagementID: got[1]}
	if row := byID[postpartum]; row.Kind != "postpartum" || row.Reason != offer.ReasonOfferExpired || row.StaffID != f.doulaID {
		t.Fatalf("postpartum row = %+v", row)
	}
	if row := byID[withdrawn]; row.Reason != offer.ReasonOfferWithdrawn || row.StaffID != "" || row.Name != testAddress {
		t.Fatalf("withdrawn row = %+v", row)
	}
}

func TestNoDoulaHandler_AnAcceptedOfferWhoseDoulaWasTakenOffHasNobodyOnIt(t *testing.T) {
	f := newFixture(t)
	offerID := f.asked(t, f.engagementID, f.doulaID, time.Hour)
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "accept"), f.doulaSession, nil), http.StatusOK)
	f.exec(t, `UPDATE engagement_attachments SET ended_at = now(), ended_by = $1, ended_reason = 'taken_off'
	            WHERE engagement_id = $2`, f.ownerID, f.engagementID)

	got := f.unanswered(t).Items

	if len(got) != 1 || got[0].Reason != offer.ReasonTakenOff {
		t.Fatalf("no answer = %+v, want the work with its Doula removed", got)
	}
}
