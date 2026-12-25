package offer_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/testdb"
)

const adminRole = "admin"

func (f fixture) declinedURL() string {
	return f.srv + "/api/practices/" + f.practiceID + "/no-doula-yet"
}

func (f fixture) declined(t *testing.T, session string) offer.NoDoulaResponse {
	t.Helper()
	var got offer.NoDoulaResponse
	decode(t, do(t, http.MethodGet, f.declinedURL(), session, nil), http.StatusOK, &got)
	return got
}

func (f fixture) declineOne(t *testing.T) {
	t.Helper()
	offerID := f.makeOffer(t, offerBody(f.doulaID, 45000))
	expectStatus(t, do(t, http.MethodPost, f.offerURL(offerID, "decline"), f.doulaSession, nil), http.StatusOK)
}

func TestNoDoulaHandler_ListsADeclineOnWorkNobodyHas(t *testing.T) {
	f := newFixture(t)
	f.declineOne(t)
	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{adminRole}, employeeType)

	for name, session := range map[string]string{ownerRole: f.ownerSession, adminRole: seedSessionFor(t, f.db, "uid-admin")} {
		got := f.declined(t, session)
		if len(got.Items) != 1 {
			t.Fatalf("%s: items = %+v, want the one decline", name, got.Items)
		}
		d := got.Items[0]
		if d.EngagementID != f.engagementID || d.Name != doulaName ||
			d.ClientName == "" || d.Kind == "" || d.At.IsZero() {
			t.Fatalf("%s: item = %+v", name, d)
		}
	}
}

func TestNoDoulaHandler_ClearsOnceSomeoneHasTheWork(t *testing.T) {
	cases := map[string]func(t *testing.T, f fixture){
		"a new Offer is open": func(t *testing.T, f fixture) {
			otherID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-doula-2", []string{doulaRole}, contractorType)
			f.makeOffer(t, offerBody(otherID, 45000))
		},
		"a Doula is on it": func(t *testing.T, f fixture) {
			employeeID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-employee", []string{doulaRole}, employeeType)
			if _, err := f.db.Admin.ExecContext(t.Context(),
				`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by) VALUES ($1, $2, 'granted', $3)`,
				f.engagementID, employeeID, f.ownerID,
			); err != nil {
				t.Fatalf("attach: %v", err)
			}
		},
		"the Engagement is completed": completeEngagement,
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t)
			f.declineOne(t)
			change(t, f)
			if got := f.declined(t, f.ownerSession); len(got.Items) != 0 {
				t.Fatalf("items = %+v, want none", got.Items)
			}
		})
	}
}

func TestNoDoulaHandler_ComesBackOnceTheNewOfferExpires(t *testing.T) {
	f := newFixture(t)
	f.declineOne(t)
	otherID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-doula-2", []string{doulaRole}, contractorType)
	expireOffer(t, f.db, f.makeOffer(t, offerBody(otherID, 45000)))

	if got := f.declined(t, f.ownerSession); len(got.Items) != 1 {
		t.Fatalf("items = %+v, want the decline back", got.Items)
	}
}

func TestNoDoulaHandler_RefusesADoulaWithoutOwnerOrAdmin(t *testing.T) {
	f := newFixture(t)
	f.declineOne(t)
	expectStatus(t, do(t, http.MethodGet, f.declinedURL(), f.doulaSession, nil), http.StatusForbidden)
}

func (f fixture) declinedAfter(t *testing.T, body offer.NoDoulaListRequest) response {
	t.Helper()
	return do(t, http.MethodPost, f.declinedURL()+"/list", f.ownerSession, body)
}

// Care that began in one instant is listed by Client name (#4661): its ids
// are random, so an order by id would differ between two copies of one set of
// records. The names repeat, so the id still has to keep a page whole.
func TestNoDoulaHandler_PagesByCursorAndNameBreaksATie(t *testing.T) {
	f := newFixture(t)
	const work = 34
	f.exec(t, `DELETE FROM engagements WHERE id = $1`, f.engagementID)
	names := make([]string, work)
	for i := range work {
		names[i] = fmt.Sprintf("Client %02d", (i*7)%work/2)
		testdb.SeedNamedEngagement(t, f.db, f.practiceID, names[i], "")
	}
	f.exec(t, `UPDATE engagements SET created_at = '2026-12-04T16:00:00Z' WHERE practice_id = $1`, f.practiceID)
	slices.Sort(names)

	first := f.declined(t, f.ownerSession)
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v", len(first.Items), first.HasMore)
	}
	last := first.Items[29]
	pagecursortest.RequireKeyed(t, first.NextCursor, pagecursor.Keyed{
		Order: "no-doula", Keys: []string{pagecursor.TimeKey(last.At), strings.ToLower(last.ClientName)}, ID: last.EngagementID,
	})
	var second offer.NoDoulaResponse
	decode(t, f.declinedAfter(t, offer.NoDoulaListRequest{Cursor: *first.NextCursor}), http.StatusOK, &second)
	if second.HasMore {
		t.Fatalf("second page = %+v, want the last", second)
	}
	var got []string
	seen := map[string]bool{}
	for _, item := range slices.Concat(first.Items, second.Items) {
		got = append(got, item.ClientName)
		seen[item.EngagementID] = true
	}
	if !slices.Equal(got, names) || len(seen) != work {
		t.Fatalf("names = %v over %d Engagements, want %v over %d", got, len(seen), names, work)
	}

	var offered offer.NoDoulaResponse
	decode(t, f.declinedAfter(t, offer.NoDoulaListRequest{Offered: true}), http.StatusOK, &offered)
	if len(offered.Items) != 0 {
		t.Fatalf("offered = %+v, want none: nobody was ever asked", offered.Items)
	}
}

// The newest leads whatever the names say, and a page can end between two
// instants.
func TestNoDoulaHandler_NewestFirstAcrossPages(t *testing.T) {
	f := newFixture(t)
	f.exec(t, `UPDATE engagements SET created_at = '2026-01-01T00:00:00Z' WHERE id = $1`, f.engagementID)
	for i := range 30 {
		_, id := testdb.SeedNamedEngagement(t, f.db, f.practiceID, "A Client", "")
		f.exec(t, `UPDATE engagements SET created_at = '2026-02-01T00:00:00Z'::timestamptz + $2 * interval '1 hour' WHERE id = $1`, id, i)
	}

	first := f.declined(t, f.ownerSession)
	var second offer.NoDoulaResponse
	decode(t, f.declinedAfter(t, offer.NoDoulaListRequest{Cursor: *first.NextCursor}), http.StatusOK, &second)

	all := slices.Concat(first.Items, second.Items)
	if len(all) != 31 || all[30].EngagementID != f.engagementID {
		t.Fatalf("rows = %d, ending on %+v, want 31 ending on the oldest", len(all), all[len(all)-1])
	}
	if !slices.IsSortedFunc(all, func(a, b offer.NoDoula) int { return b.At.Compare(a.At) }) {
		t.Fatalf("rows = %+v, want newest first", all)
	}
}

func TestNoDoulaHandler_RefusesABadCursorAndOneInTheAddress(t *testing.T) {
	f := newFixture(t)
	for name, cursor := range map[string]string{
		"not a cursor":  "not-a-cursor",
		"no name":       pagecursor.EncodeKeyed("no-doula", []string{pagecursor.TimeKey(time.Now())}, f.engagementID),
		"no instant":    pagecursor.EncodeKeyed("no-doula", []string{"soon", "ada"}, f.engagementID),
		"another order": pagecursor.EncodeKeyed("name", []string{pagecursor.TimeKey(time.Now()), "ada"}, f.engagementID),
	} {
		t.Run(name, func(t *testing.T) {
			expectStatus(t, f.declinedAfter(t, offer.NoDoulaListRequest{Cursor: cursor}), http.StatusBadRequest)
		})
	}
	expectStatus(t, do(t, http.MethodGet, f.declinedURL()+"?cursor=any", f.ownerSession, nil), http.StatusBadRequest)
	expectStatus(t, do(t, http.MethodPost, f.declinedURL()+"/list", f.doulaSession, offer.NoDoulaListRequest{}), http.StatusForbidden)
	expectStatus(t, do(t, http.MethodPost, f.declinedURL()+"/list", f.ownerSession, "not an object"), http.StatusBadRequest)
}
