package offer_test

import (
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/testdb"
)

func (f fixture) group(t *testing.T, group, cursor string) offer.ListResponse {
	t.Helper()
	var page offer.ListResponse
	decode(t, do(t, http.MethodGet,
		f.srv+"/api/practices/"+f.practiceID+"/offers?group="+group+"&cursor="+url.QueryEscape(cursor),
		f.doulaSession, nil), http.StatusOK, &page)
	return page
}

// seedOffer writes one Offer to the Doula on an Engagement of its own,
// sent an hour ago, running out after expiresIn and, unless it is live,
// closed closedAgo ago.
func (f fixture) seedOffer(t *testing.T, state offer.State, expiresIn, closedAgo time.Duration) string {
	t.Helper()
	_, engagementID := testdb.SeedEngagement(t, f.db, f.practiceID)
	var kind, decider, decidedAt, availableAt, pickID any
	now := time.Now()
	stored := state
	switch state {
	case offer.StateOffered:
	case offer.StateAccepted, offer.StateDeclined, offer.StateWithdrawn, offer.StateSuperseded:
		kind, decider, decidedAt = "staff", f.ownerID, now.Add(-closedAgo)
	case offer.StateExpired:
		stored = offer.StateOffered
	case offer.StateAvailable:
		availableAt = now
		pickID = testdb.Scalar[string](t, f.db.Admin,
			`INSERT INTO family_picks (engagement_id, family_decides_by, runs_out_at, opened_at, opened_by)
			 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			engagementID, now.Add(expiresIn), now.Add(expiresIn), now.Add(-time.Hour), f.ownerID)
	}
	return testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO engagement_offers (engagement_id, staff_id, employment_type, amount_cents, client_first_initial,
		                                client_area, due_date, state, offered_by, offered_at, expires_at,
		                                decided_at, decided_by, decided_by_kind, available_at, family_pick_id)
		 VALUES ($1, $2, 'contractor', 45000, 'R', 'North side', '2027-01-01', $3, $4, $5, $6, $7, $8, $9, $10, $11)
		 RETURNING id`,
		engagementID, f.doulaID, stored, f.ownerID, now.Add(-30*24*time.Hour), now.Add(expiresIn),
		decidedAt, decider, kind, availableAt, pickID)
}

func ids(page offer.ListResponse) []string {
	got := []string{}
	for _, item := range page.Items {
		got = append(got, item.OfferID)
	}
	return got
}

func TestInboxHandler_EveryStateIsInOneGroupInItsOwnOrder(t *testing.T) {
	f := newFixture(t)
	later := f.seedOffer(t, offer.StateOffered, 72*time.Hour, 0)
	sooner := f.seedOffer(t, offer.StateAvailable, 24*time.Hour, 0)
	older := f.seedOffer(t, offer.StateAccepted, time.Hour, 48*time.Hour)
	newer := f.seedOffer(t, offer.StateAccepted, time.Hour, time.Hour)
	declined := f.seedOffer(t, offer.StateDeclined, time.Hour, 4*time.Hour)
	withdrawn := f.seedOffer(t, offer.StateWithdrawn, time.Hour, time.Hour)
	superseded := f.seedOffer(t, offer.StateSuperseded, time.Hour, 3*time.Hour)
	expired := f.seedOffer(t, offer.StateExpired, -2*time.Hour, 0)

	for group, want := range map[string][]string{
		"to-answer": {sooner, later},
		"work":      {newer, older},
		"closed":    {withdrawn, expired, superseded, declined},
	} {
		if got := ids(f.group(t, group, "")); !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", group, got, want)
		}
	}
	for _, item := range f.group(t, "closed", "").Items {
		if item.ClientFirstInitial+item.ClientArea+item.DueDate+item.DueMonth+item.EngagementID != "" {
			t.Errorf("a closed Offer says something about the Client: %+v", item)
		}
		if item.DecidedAt == nil || item.OfferedAt == "" || item.AmountCents == nil {
			t.Errorf("a closed Offer is missing its days or its fee: %+v", item)
		}
	}
}

func TestInboxHandler_AnExpiryMovesAnOfferToClosed(t *testing.T) {
	f := newFixture(t)
	offerID := f.seedOffer(t, offer.StateOffered, time.Hour, 0)
	expiresAt := time.Now().Add(time.Hour).Truncate(time.Microsecond).UTC()
	setExpiresAt(t, f.db, offerID, expiresAt)

	before := atClock(t, f, expiresAt.Add(-expiryEdge))
	if n := len(before.group(t, "to-answer", "").Items); n != 1 {
		t.Fatalf("to answer before the expiry = %d, want 1", n)
	}
	after := atClock(t, f, expiresAt)
	if n := len(after.group(t, "to-answer", "").Items); n != 0 {
		t.Fatalf("to answer at the expiry = %d, want none", n)
	}
	if n := len(after.group(t, "closed", "").Items); n != 1 {
		t.Fatalf("closed at the expiry = %d, want 1", n)
	}
}

func TestInboxHandler_EachGroupPagesByItsOwnCursor(t *testing.T) {
	f := newFixture(t)
	for i := range 31 {
		step := time.Duration(i) * time.Minute
		f.seedOffer(t, offer.StateOffered, time.Hour+step, 0)
		f.seedOffer(t, offer.StateAccepted, time.Hour, step)
		f.seedOffer(t, offer.StateDeclined, time.Hour, step)
	}

	column := map[string]string{"to-answer": "expires_at", "work": "decided_at", "closed": "decided_at"}
	for group, key := range column {
		first := f.group(t, group, "")
		if len(first.Items) != 30 || !first.HasMore {
			t.Fatalf("%s first page = %d items, hasMore %v", group, len(first.Items), first.HasMore)
		}
		last := first.Items[29].OfferID
		at := testdb.Scalar[time.Time](t, f.db.Admin, `SELECT `+key+` FROM engagement_offers WHERE id = $1`, last)
		got, err := pagecursor.DecodeKeyed(*first.NextCursor, group)
		if err != nil {
			t.Fatalf("%s cursor: %v", group, err)
		}
		held, err := pagecursor.ParseTimeKey(got.Keys[0])
		if err != nil || !held.Equal(at) {
			t.Fatalf("%s cursor holds %v, want %v", group, got.Keys, at)
		}
		pagecursortest.RequireKeyed(t, first.NextCursor, pagecursor.Keyed{Order: group, Keys: got.Keys, ID: last})

		second := f.group(t, group, *first.NextCursor)
		if len(second.Items) != 1 || second.HasMore || slices.Contains(ids(first), second.Items[0].OfferID) {
			t.Fatalf("%s second page = %v", group, ids(second))
		}
	}
}

func TestInboxHandler_RefusesAnUnknownGroupAndAnotherGroupsCursor(t *testing.T) {
	f := newFixture(t)
	other := pagecursor.EncodeKeyed("work", []string{pagecursor.TimeKey(time.Now())}, f.doulaID)
	noKey := pagecursor.EncodeKeyed("closed", nil, f.doulaID)
	for _, query := range []string{
		"group=archived",
		"group=closed&cursor=" + other,
		"group=closed&cursor=" + noKey,
	} {
		expectStatus(t, do(t, http.MethodGet, f.srv+"/api/practices/"+f.practiceID+"/offers?"+query, f.doulaSession, nil),
			http.StatusBadRequest)
	}
}
