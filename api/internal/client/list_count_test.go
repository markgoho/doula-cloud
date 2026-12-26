package client_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// everyoneQuery asks for every Client, past ones included.
const everyoneQuery = "?all=true"

// readClients reads one page of the Clients list at query and requires the
// 200. A query with a cursor goes as the POST, which is the only way the list
// takes one (#4011).
func readClients(t *testing.T, srvURL, session, practiceID, query string) client.ListResponse {
	t.Helper()
	if req := listRequest(t, query); req.Cursor != "" {
		return listByNameResponse(t, srvURL, session, practiceID, req)
	}
	resp := authedGet(t, session, srvURL+"/api/practices/"+practiceID+"/clients"+query)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET clients%s = %d, want 200", query, resp.StatusCode)
	}
	return reqtest.Decode[client.ListResponse](t, resp)
}

// listRequest is the POST body that asks for what a query string asks for.
func listRequest(t *testing.T, query string) client.ListRequest {
	t.Helper()
	q, err := url.ParseQuery(strings.TrimPrefix(query, "?"))
	if err != nil {
		t.Fatalf("query %q: %v", query, err)
	}
	on := func(key string) bool { return q.Get(key) == "true" }
	return client.ListRequest{
		All: on("all"), Mine: on("mine"), Owes: on("owes"),
		Unsigned: on("unsigned"), Live: on("live"),
		Care: q.Get("care"), Doula: q.Get("doula"), Due: q.Get("due"), DueFrom: q.Get("dueFrom"), DueTo: q.Get("dueTo"),
		Order: q.Get("order"), Cursor: q.Get("cursor"),
	}
}

func wantClientCount(t *testing.T, page client.ListResponse, want int) {
	t.Helper()
	if page.ClientCount == nil {
		t.Fatalf("clientCount absent, want %d", want)
	}
	if *page.ClientCount != want {
		t.Fatalf("clientCount = %d, want %d", *page.ClientCount, want)
	}
}

// pagedClients walks every page of the list at query and returns how many rows it holds.
func pagedClients(t *testing.T, srvURL, session, practiceID, query string) int {
	t.Helper()
	rows := 0
	page := readClients(t, srvURL, session, practiceID, query)
	for {
		rows += len(page.Items)
		if page.NextCursor == nil {
			return rows
		}
		page = readClients(t, srvURL, session, practiceID, query+"&cursor="+*page.NextCursor)
	}
}

// TestListHandler_FirstPageCarriesTheTotalOfTheNarrowing is #2867: the first
// page says how many Clients the narrowing matches, whole rather than the
// page's, and a page after it says nothing.
func TestListHandler_FirstPageCarriesTheTotalOfTheNarrowing(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-client-count", []string{ownerRole}, "employee")
	for i := range 31 {
		testdb.SeedEngagementInStatus(t, db, practiceID, fmt.Sprintf("Counted %02d", i), "", "active")
	}
	testdb.SeedNamedClient(t, db, practiceID, "Idle Client", "")

	srv, session := newServer(t, db, "staff-owner-client-count")
	defer srv.Close()

	first := readClients(t, srv.URL, session, practiceID, "?all=false")
	if len(first.Items) != 30 || !first.HasMore {
		t.Fatalf("first page = %d items, hasMore=%v, want 30/true", len(first.Items), first.HasMore)
	}
	wantClientCount(t, first, 31)

	second := readClients(t, srv.URL, session, practiceID, "?cursor="+*first.NextCursor)
	if second.ClientCount != nil || second.CareCounts != nil {
		t.Fatalf("second page clientCount = %v, careCounts = %v, want both absent", second.ClientCount, second.CareCounts)
	}

	wantClientCount(t, readClients(t, srv.URL, session, practiceID, everyoneQuery), 32)

	named := listByNameResponse(t, srv.URL, session, practiceID, client.ListRequest{Name: "counted 07"})
	wantClientCount(t, named, 1)
}

func listByNameResponse(t *testing.T, srvURL, session, practiceID string, req client.ListRequest) client.ListResponse {
	t.Helper()
	resp := authedJSON(t, session, http.MethodPost, srvURL+"/api/practices/"+practiceID+"/clients/list", req)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("POST clients/list = %d, want 200", resp.StatusCode)
	}
	return reqtest.Decode[client.ListResponse](t, resp)
}

// TestListHandler_ContractorTotalIsTheRowsSheCanPageThrough: her total is
// narrowed by her attachments as her rows are, so it never tells her the
// Practice's size; with none it is 0.
func TestListHandler_ContractorTotalIsTheRowsSheCanPageThrough(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-contractor-count", []string{doulaRole}, "employee")
	const contractorUID = "contractor-count"
	staffID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)
	const attached = 31
	for i := range attached {
		_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Mine", fmt.Sprintf("count-mine-%d@example.com", i), "active")
		testdb.SeedGrantedAttachment(t, db, engagementID, staffID)
	}
	for i := range 4 {
		testdb.SeedEngagementInStatus(t, db, practiceID, "Not mine", fmt.Sprintf("count-other-%d@example.com", i), "active")
	}

	const unattachedUID = "contractor-count-none"
	testdb.SeedContractorAtPractice(t, db, practiceID, unattachedUID)

	srv, session := newServer(t, db, contractorUID)
	defer srv.Close()

	wantClientCount(t, readClients(t, srv.URL, session, practiceID, everyoneQuery), attached)
	if rows := pagedClients(t, srv.URL, session, practiceID, everyoneQuery); rows != attached {
		t.Fatalf("rows paged through = %d, want the total %d", rows, attached)
	}

	noneSrv, noneSession := newServer(t, db, unattachedUID)
	defer noneSrv.Close()
	wantClientCount(t, readClients(t, noneSrv.URL, noneSession, practiceID, everyoneQuery), 0)
}

// TestListHandler_MineTotalIsHerOwnClients: ?mine=true narrows the count the
// way it narrows the rows.
func TestListHandler_MineTotalIsHerOwnClients(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-mine-count", []string{ownerRole}, "employee")
	const doulaUID = "employee-doula-mine-count"
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, doulaUID, []string{doulaRole}, "employee")
	for i := range 2 {
		_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Mine", fmt.Sprintf("mine-count-%d@example.com", i), "active")
		testdb.SeedGrantedAttachment(t, db, engagementID, doulaID)
	}
	testdb.SeedEngagementInStatus(t, db, practiceID, "Theirs", "theirs-count@example.com", "active")

	srv, session := newServer(t, db, doulaUID)
	defer srv.Close()

	wantClientCount(t, readClients(t, srv.URL, session, practiceID, ""), 3)
	wantClientCount(t, readClients(t, srv.URL, session, practiceID, "?mine=true"), 2)
}

// TestListHandler_PastMineIsTheCareTheDoulaFinished: care ends every
// Attachment on it, so ?mine=true on the Past list reads who was on it then.
func TestListHandler_PastMineIsTheCareTheDoulaFinished(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-mine-past", []string{ownerRole}, "employee")
	const doulaUID, contractorUID = "employee-doula-mine-past", "contractor-doula-mine-past"
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, doulaUID, []string{doulaRole}, "employee")
	contractorID := testdb.SeedStaffAtPractice(t, db, practiceID, contractorUID, []string{doulaRole}, "contractor")
	seed := func(name, reason string) string {
		t.Helper()
		clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, name, "", "completed")
		for _, staffID := range []string{doulaID, contractorID} {
			testdb.SeedGrantedAttachment(t, db, engagementID, staffID)
			if _, err := db.Admin.ExecContext(t.Context(),
				`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = $3 WHERE engagement_id = $1 AND staff_id = $2`,
				engagementID, staffID, reason); err != nil {
				t.Fatalf("end the Attachment: %v", err)
			}
		}
		return clientID
	}
	finished := seed("Finished", "engagement_completed")
	seed("Taken off", "taken_off")

	srv, session := newServer(t, db, doulaUID)
	defer srv.Close()
	wantExactly(t, "past, mine", listWith(t, srv.URL, session, practiceID, "?care=past&mine=true"), finished)

	contractorSrv, contractorSession := newServer(t, db, contractorUID)
	defer contractorSrv.Close()
	wantExactly(t, "past, contractor", listWith(t, contractorSrv.URL, contractorSession, practiceID, "?care=past"))
}

// TestListHandler_CareCountsAreWhatTheNarrowingHoldsInEveryGroup: whichever
// care the list is asked for, the counts say what the same narrowing holds in
// the others, so one of them can be chosen knowing what the rest hide.
func TestListHandler_CareCountsAreWhatTheNarrowingHoldsInEveryGroup(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Care Counts Practice")
	const doulaUID, contractorUID = "staff-care-counts-doula", "staff-care-counts-contractor"
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, doulaUID, []string{doulaRole}, "employee")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)

	near, nearEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Near", "", "active")
	setDueDate(t, db, nearEngagement, daysFromToday(20))
	later, laterEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Later", "", "active")
	setDueDate(t, db, laterEngagement, daysFromToday(40))
	testdb.SeedGrantedAttachment(t, db, laterEngagement, doulaID)
	testdb.SeedGrantedAttachment(t, db, laterEngagement, contractorID)
	undated, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Undated", "", "active")
	bare := testdb.SeedNamedClient(t, db, practiceID, "Bare", "")
	waiting := testdb.SeedNamedClient(t, db, practiceID, "Waiting", "")
	seedPendingRequest(t, db, practiceID, waiting, doulaID, "birth")

	// Past care, one of them still owing, and a returning Client in care again
	// with someone else.
	finish := func(engagementID, staffID string) {
		t.Helper()
		testdb.SeedGrantedAttachment(t, db, engagementID, staffID)
		if _, err := db.Admin.ExecContext(t.Context(),
			`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'engagement_completed' WHERE engagement_id = $1`, engagementID); err != nil {
			t.Fatalf("end the Attachment: %v", err)
		}
	}
	owing, owingEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Owing", "", "completed")
	seedClientInvoice(t, db, practiceID, seedClientContract(t, db, owingEngagement, "signed"), "open", 150000)
	finish(owingEngagement, doulaID)
	settled, settledEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Settled", "", "completed")
	finish(settledEngagement, contractorID)
	returning, returningEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Returning", "", "completed")
	finish(returningEngagement, doulaID)
	seedEngagementForClient(t, db, returning, practiceID, "active", "postpartum")

	srv, session := newServer(t, db, doulaUID)
	defer srv.Close()
	everyone := client.CareCounts{OnCall: 1, DueLater: 1, Ongoing: 2, NotYet: 2, Past: 2}
	for query, want := range map[string]struct {
		counts client.CareCounts
		ids    []string
	}{
		everyoneQuery:                      {everyone, []string{near, later, undated, returning, waiting, bare, owing, settled}},
		"?care=inCare":                     {everyone, []string{near, later, undated, returning}},
		"?care=notYet":                     {everyone, []string{waiting, bare}},
		"?care=past":                       {everyone, []string{owing, settled}},
		"?care=inCare&owes=true":           {client.CareCounts{Past: 1}, nil},
		"?all=true&mine=true":              {client.CareCounts{DueLater: 1, NotYet: 1, Past: 1}, []string{later, waiting, owing}},
		"?all=true&doula=" + doulaID:       {client.CareCounts{DueLater: 1, Past: 1}, []string{later, owing}},
		"?care=past&doula=" + contractorID: {client.CareCounts{DueLater: 1, Past: 1}, []string{settled}},
	} {
		page := readClients(t, srv.URL, session, practiceID, query)
		wantExactly(t, query, page.Items, want.ids...)
		wantClientCount(t, page, len(want.ids))
		if page.CareCounts == nil || *page.CareCounts != want.counts {
			t.Errorf("%s: careCounts = %+v, want %+v", query, page.CareCounts, want.counts)
		}
	}

	contractorSrv, contractorSession := newServer(t, db, contractorUID)
	defer contractorSrv.Close()
	if got := readClients(t, contractorSrv.URL, contractorSession, practiceID, everyoneQuery); got.CareCounts == nil || *got.CareCounts != (client.CareCounts{DueLater: 1}) {
		t.Errorf("a contractor's careCounts = %+v, want only the care open to them", got.CareCounts)
	}
}
