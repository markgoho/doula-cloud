package activityfeed_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// #3624: ?client= reads one Client's record and all of her care, every
// kind, a small edit marked small; ?engagement= reads one piece of care.
// Each entry names the Staff member who acted, so a screen can say "You".
func TestPracticeHandler_NarrowsToAClientAndToAPieceOfCare(t *testing.T) {
	db := testdb.New(t)
	const uid = "owner-feed-subjects"
	practiceID := testdb.SeedPractice(t, db, "Feed Subjects Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, employeeType)
	clientID, firstEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Subject Client", "feed-subjects@example.com", "active")
	secondEngagement := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO engagements (client_id, practice_id, status, kind) VALUES ($1, $2, 'active', 'postpartum') RETURNING id`, clientID, practiceID)
	_, otherEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Other Subject", "feed-subjects-other@example.com", "active")

	at := time.Date(2026, 12, 1, 15, 0, 0, 0, time.UTC)
	seedAt(t, db, practiceID, activity.SubjectEngagement, firstEngagement, string(activity.ActionEngagementCreated), ownerID, at)
	seedAt(t, db, practiceID, activity.SubjectClient, clientID, "updated", ownerID, at.Add(time.Hour))
	seedAt(t, db, practiceID, activity.SubjectEngagement, secondEngagement, string(activity.ActionCarePlanEdited), ownerID, at.Add(2*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectEngagement, otherEngagement, string(activity.ActionVisitLogged), ownerID, at.Add(3*time.Hour))
	seedAt(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionPracticeNameChanged), ownerID, at.Add(4*time.Hour))

	base := "/api/practices/" + practiceID + "/activity"
	for query, want := range map[string][]string{
		"?client=" + clientID:                           {string(activity.ActionCarePlanEdited), "updated", string(activity.ActionEngagementCreated)},
		"?engagement=" + secondEngagement:               {string(activity.ActionCarePlanEdited)},
		"?engagement=" + firstEngagement:                {string(activity.ActionEngagementCreated)},
		"?client=" + clientID + "&kind=money":           {},
		"?engagement=" + otherEngagement + "&kind=care": {string(activity.ActionVisitLogged)},
	} {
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

	items := readPage(t, db, uid, base+"?client="+clientID).Items
	if !items[0].Small || !items[1].Small || items[2].Small {
		t.Errorf("small = %v %v %v, want the Care Plan edit and the record edit small, the start of care not", items[0].Small, items[1].Small, items[2].Small)
	}
	if items[0].ActorStaffID != ownerID {
		t.Errorf("actorStaffId = %q, want %q", items[0].ActorStaffID, ownerID)
	}

	srv, session := newServer(t, db, uid)
	defer srv.Close()
	for _, query := range []string{"?client=millie", "?engagement=birth"} {
		reqtest.ExpectStatus(t, http.MethodGet, srv.URL+base+query, http.StatusBadRequest, reqtest.Session(session))
	}
}
