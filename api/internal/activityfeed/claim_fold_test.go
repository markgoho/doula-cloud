package activityfeed_test

import (
	"encoding/json/v2"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/testdb"
)

// Small sealed entries fold by the Claim they are about, on either side of a
// page boundary, and as one for a reader who may not read Claims (#4171).
func TestPracticeHandler_SealedClaimEntriesFoldByClaim(t *testing.T) {
	db := testdb.New(t)
	const uid = "owner-claim-folds"
	const noRoleUID = "no-role-claim-folds"
	practiceID := testdb.SeedPractice(t, db, "Claim Folds Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, employeeType)
	testdb.SeedStaffAtPractice(t, db, practiceID, noRoleUID, []string{}, employeeType)
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Claim Client", "claim-folds@example.com", "active")
	claims := []string{testdb.SeedClaim(t, db, practiceID, engagementID), testdb.SeedClaim(t, db, practiceID, engagementID)}

	checked := activity.ActionClaimStatusChecked
	day := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	record := func(claimID string, minute int) {
		t.Helper()
		tx := db.BeginAs(t, testdb.Practice(practiceID))
		defer func() { _ = tx.Rollback() }()
		if err := engagement.RecordSealedFact(t.Context(), tx, practiceID, engagementID, activity.StaffActor(ownerID), checked,
			map[string]any{activity.DiffKeyClaimID: claimID}); err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Admin.ExecContext(t.Context(), `UPDATE activity SET created_at = $1 WHERE created_at > $2`,
			day.Add(time.Duration(minute)*time.Minute), day.Add(24*time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ALTER TABLE activity ALTER COLUMN created_at SET DEFAULT '2027-06-01'`); err != nil {
		t.Fatal(err)
	}
	url := "/api/practices/" + practiceID + "/activity"
	folded := func(as string, items []activityfeed.PracticeEntry) (counts []int, opens []string) {
		for _, entry := range items {
			if entry.Action != string(checked) {
				continue
			}
			counts = append(counts, entry.Count)
			if entry.Opens != nil {
				opens = append(opens, entry.Opens.ClaimID)
			}
		}
		t.Logf("%s reads %v, %v", as, counts, opens)
		return counts, opens
	}

	record(claims[0], 1)
	record(claims[0], 2)
	record(claims[0], 3)
	if counts, opens := folded("the Owner, one Claim", readPage(t, db, uid, url).Items); !slices.Equal(counts, []int{3}) || !slices.Equal(opens, claims[:1]) {
		t.Errorf("one Claim: counts %v, opens %v, want one run of 3", counts, opens)
	}

	record(claims[1], 4)
	record(claims[0], 5)
	record(claims[1], 6)
	for i := range 29 {
		seedAt(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), ownerID, day.Add(time.Hour+time.Duration(i)*time.Minute))
	}
	first := readPage(t, db, uid, url)
	if !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %+v, want more", first)
	}
	counts, opens := folded("the Owner, page one", first.Items)
	if !slices.Equal(counts, []int{2}) || !slices.Equal(opens, claims[1:]) {
		t.Errorf("page one: counts %v, opens %v, want the second Claim's run of 2", counts, opens)
	}
	counts, opens = folded("the Owner, page two", readPage(t, db, uid, url+"?cursor="+*first.NextCursor).Items)
	if !slices.Equal(counts, []int{4}) || !slices.Equal(opens, claims[:1]) {
		t.Errorf("page two: counts %v, opens %v, want the first Claim's run of 4", counts, opens)
	}

	mixed := readPage(t, db, noRoleUID, url)
	counts, opens = folded("no role", mixed.Items)
	if !slices.Equal(counts, []int{6}) || len(opens) != 0 {
		t.Errorf("no role: counts %v, opens %v, want one run of 6 that opens nothing", counts, opens)
	}
	body, err := json.Marshal(mixed)
	if err != nil {
		t.Fatal(err)
	}
	for _, claimID := range claims {
		if strings.Contains(string(body), claimID) {
			t.Errorf("no role: the response holds a Claim id: %s", body)
		}
	}
}
