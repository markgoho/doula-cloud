package activityfeed_test

import (
	"encoding/json/jsontext"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func seedAt(t *testing.T, db *testdb.DB, practiceID, subjectKind, subjectID, action, staffID string, at time.Time) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
		 VALUES ($1, $2, $3, $4, '{}', 'staff', $5, $6)`,
		practiceID, subjectKind, subjectID, action, staffID, at,
	); err != nil {
		t.Fatalf("seed %s: %v", action, err)
	}
}

func readPage(t *testing.T, db *testdb.DB, uid, url string) activityfeed.PracticeListResponse {
	t.Helper()
	srv, session := newServer(t, db, uid)
	defer srv.Close()
	return reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet, srv.URL+url, http.StatusOK, reqtest.Session(session))
}

// #3623: small edits by one person to one thing on one day in the
// Practice's own zone fold into the newest, which reads the run's count;
// a run whose rows sit on both sides of a page edge folds the same, and
// its older rows appear on no page.
// expectActions reads each narrowing and checks the actions it gives, in order.
func expectActions(t *testing.T, db *testdb.DB, uid, base string, cases map[string][]string) {
	t.Helper()
	for query, want := range cases {
		got := readPage(t, db, uid, base+query)
		if len(got.Items) != len(want) {
			t.Errorf("%s: %d entries, want %v", query, len(got.Items), want)
			continue
		}
		for i, entry := range got.Items {
			if entry.Action != want[i] {
				t.Errorf("%s: entry %d = %s, want %s", query, i, entry.Action, want[i])
			}
		}
	}
}

func TestPracticeHandler_FoldsASameDayRunAcrossAPageEdge(t *testing.T) {
	db := testdb.New(t)
	const uid = "owner-feed-folds"
	practiceID := testdb.SeedPractice(t, db, "Feed Folds Practice")
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET timezone = 'America/Los_Angeles' WHERE id = $1`, practiceID); err != nil {
		t.Fatal(err)
	}
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, employeeType)
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Fold Client", "feed-folds@example.com", "active")

	edited := string(activity.ActionCarePlanEdited)
	day := time.Date(2026, 12, 10, 8, 0, 0, 0, time.UTC) // midnight in Los Angeles
	seedAt(t, db, practiceID, activity.SubjectEngagement, engagementID, edited, ownerID, day.Add(-30*time.Minute))
	seedAt(t, db, practiceID, activity.SubjectEngagement, engagementID, edited, ownerID, day.Add(30*time.Minute))
	const visits = 40
	for i := range visits {
		seedAt(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), ownerID, day.Add(time.Hour+time.Duration(i)*time.Minute))
	}
	seedAt(t, db, practiceID, activity.SubjectEngagement, engagementID, edited, ownerID, day.Add(12*time.Hour))

	first := readPage(t, db, uid, "/api/practices/"+practiceID+"/activity")
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v", len(first.Items), first.HasMore)
	}
	second := readPage(t, db, uid, "/api/practices/"+practiceID+"/activity?cursor="+*first.NextCursor)
	if second.HasMore {
		t.Fatal("second page has more, want the end")
	}
	all := slices.Concat(first.Items, second.Items)
	if len(all) != visits+2 {
		t.Fatalf("entries = %d, want %d visits and two edits", len(all), visits)
	}
	seen := map[string]bool{}
	var counts []int
	for _, entry := range all {
		if seen[entry.ID] {
			t.Fatalf("entry %s on both pages", entry.ID)
		}
		seen[entry.ID] = true
		if entry.Action == edited {
			counts = append(counts, entry.Count)
		} else if entry.Count != 1 {
			t.Errorf("%s count = %d, want 1", entry.Action, entry.Count)
		}
	}
	if len(counts) != 2 || counts[0] != 2 || counts[1] != 1 {
		t.Errorf("edit counts = %v, want [2 1]: the run of Dec 10 in Los Angeles, then the one of Dec 9", counts)
	}
	if all[0].Action != edited || all[0].Group != activity.GroupCare {
		t.Errorf("newest = %+v, want the folded edit, in care", all[0])
	}
}

func TestPracticeHandler_NarrowsByKindAndPerson(t *testing.T) {
	db := testdb.New(t)
	const uid = "owner-feed-narrows"
	practiceID := testdb.SeedPractice(t, db, "Feed Narrows Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, employeeType)
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, "doula-feed-narrows", []string{doulaRole}, employeeType)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Narrow Client", "feed-narrows@example.com", "active")

	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), activity.StaffActor(doulaID))
	testdb.SeedActivityWithDiff(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionInvoiceRaised), activity.StaffActor(ownerID), []byte(`{"amountCents":75000,"stripeId":"pi_1"}`))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionPracticeNameChanged), activity.StaffActor(ownerID))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), activity.ClientActor(clientID))

	base := "/api/practices/" + practiceID + "/activity"
	expectActions(t, db, uid, base, map[string][]string{
		"?kind=money":                  {string(activity.ActionInvoiceRaised)},
		"?kind=practice":               {string(activity.ActionPracticeNameChanged)},
		"?person=" + doulaID:           {string(activity.ActionVisitLogged)},
		"?kind=care&person=" + ownerID: {},
		"?kind=money,practice":         {string(activity.ActionPracticeNameChanged), string(activity.ActionInvoiceRaised)},
		"?person=clients":              {string(activity.ActionVisitLogged)},
		"?person=clients," + doulaID:   {string(activity.ActionVisitLogged), string(activity.ActionVisitLogged)},
	})

	money := readPage(t, db, uid, base+"?kind=money").Items[0]
	if money.Group != activity.GroupMoney || money.Facts == nil || money.Facts.Kind != activity.DetailAmount ||
		len(money.Facts.Values) != 1 || money.Facts.Values["amountCents"] != float64(75000) {
		t.Errorf("money entry = group %q facts %+v, want money and only its amount", money.Group, money.Facts)
	}
	if money.Opens != nil {
		t.Errorf("money entry opens %+v, want nothing: its diff names no invoice", money.Opens)
	}

	srv, session := newServer(t, db, uid)
	defer srv.Close()
	for query, field := range map[string]string{"?kind=everything": "kind", "?person=priya": "person"} {
		resp := reqtest.Get(t, srv.URL+base+query, reqtest.Session(session))
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400 naming %s", query, resp.StatusCode, field)
		}
	}
}

// One read gives a Client's latest moments across all of her care, three
// to a page: her record and every Engagement of hers, no small edit, no
// other Client's, and for a contractor nothing she could not read.
func TestClientMomentsHandler_ReadsTheClientsLatestAcrossHerCare(t *testing.T) {
	db := testdb.New(t)
	const uid = "owner-feed-moments"
	practiceID := testdb.SeedPractice(t, db, "Feed Moments Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, employeeType)
	clientID, firstEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Moments Client", "feed-moments@example.com", "active")
	secondEngagement := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO engagements (client_id, practice_id, status, kind) VALUES ($1, $2, 'active', 'postpartum') RETURNING id`, clientID, practiceID)
	_, otherEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Other Client", "feed-moments-other@example.com", "active")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, "contractor-feed-moments")
	testdb.SeedGrantedAttachment(t, db, secondEngagement, contractorID)

	at := time.Date(2026, 12, 1, 15, 0, 0, 0, time.UTC)
	seedAt(t, db, practiceID, activity.SubjectEngagement, firstEngagement, string(activity.ActionEngagementCreated), ownerID, at)
	seedAt(t, db, practiceID, activity.SubjectEngagement, secondEngagement, string(activity.ActionInvoicePaid), ownerID, at.Add(time.Hour))
	seedAt(t, db, practiceID, activity.SubjectClient, clientID, "note_added", ownerID, at.Add(2*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectEngagement, secondEngagement, string(activity.ActionVisitLogged), ownerID, at.Add(3*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectEngagement, firstEngagement, string(activity.ActionCarePlanEdited), ownerID, at.Add(4*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectEngagement, otherEngagement, string(activity.ActionVisitLogged), ownerID, at.Add(5*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionPracticeNameChanged), ownerID, at.Add(6*time.Hour))

	url := "/api/practices/" + practiceID + "/clients/" + clientID + "/moments"
	got := readPage(t, db, uid, url)
	want := []string{string(activity.ActionVisitLogged), "note_added", string(activity.ActionInvoicePaid)}
	if len(got.Items) != 3 || !got.HasMore || got.NextCursor == nil {
		t.Fatalf("moments = %+v, want three and more", got)
	}
	for i, entry := range got.Items {
		if entry.Action != want[i] {
			t.Errorf("moment %d = %s, want %s", i, entry.Action, want[i])
		}
	}
	pagecursortest.RequireTimeAndID(t, got.NextCursor, at.Add(time.Hour), testdb.Scalar[string](t, db.Admin,
		`SELECT id FROM activity WHERE subject_id = $1 AND action = $2`, secondEngagement, string(activity.ActionInvoicePaid)))
	rest := readPage(t, db, uid, url+"?cursor="+*got.NextCursor)
	if len(rest.Items) != 1 || rest.Items[0].Action != string(activity.ActionEngagementCreated) || rest.HasMore {
		t.Errorf("rest = %+v, want the Engagement's creation and the end", rest)
	}

	srv, session := newServer(t, db, uid)
	defer srv.Close()
	reqtest.ExpectStatus(t, http.MethodGet, srv.URL+url+"?cursor=nonsense", http.StatusBadRequest, reqtest.Session(session))

	contractor := readPage(t, db, "contractor-feed-moments", url)
	if len(contractor.Items) != 2 || contractor.Items[0].Action != string(activity.ActionVisitLogged) || contractor.Items[1].Action != "note_added" {
		t.Errorf("contractor reads %+v, want the Visit on the Engagement she is on and the record she reaches through it, and no money", contractor.Items)
	}

	fixture.EraseClient(t, db, clientID)
	erased := readPage(t, db, uid, url).Items
	if len(erased) == 0 {
		t.Fatal("an erased Client's moments read nothing, want her record's entries without her")
	}
	for _, entry := range erased {
		if entry.Opens != nil || entry.Facts != nil || strings.Contains(entry.SubjectName, "Moments") {
			t.Errorf("an erased Client's %s reads %q, opens %+v, facts %+v; want none of her", entry.Action, entry.SubjectName, entry.Opens, entry.Facts)
		}
	}
}

func TestPracticeHandler_TwoDifferentInvoiceMailsNeverFoldIntoOne(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	uid := fixture.Staff(t, db, p, fixture.Owner()).UID
	e := fixture.Engagement(t, db, p)
	for _, notice := range []string{"raised", "payment_received"} {
		testdb.SeedActivityWithDiff(t, db, p.ID, activity.SubjectEngagement, e.ID, string(activity.ActionInvoiceNoticeSent), activity.SystemActor(),
			jsontext.Value(`{"invoiceId":"00000000-0000-4000-8000-000000000001","notice":"`+notice+`"}`))
	}
	srv, session := newServer(t, db, uid)
	defer srv.Close()
	got := reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet, srv.URL+"/api/practices/"+p.ID+"/activity", http.StatusOK, reqtest.Session(session))
	if len(got.Items) != 2 {
		t.Fatalf("items = %d, want each mail on its own row", len(got.Items))
	}
}
