package activityfeed_test

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/testdb"
)

func TestPracticeHandler_OnCallChangedRowCarriesItsBeforeAndAfter(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-on-call-changed"
	practiceID := testdb.SeedPractice(t, db, "Feed On Call Changed Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)
	actor := activity.StaffActor(ownerID)

	testdb.SeedActivityWithDiff(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionPracticeOnCallChanged), actor,
		jsontext.Value(`{"before":{"startRule":"gestational_week","startWeek":37,"graceDays":14,"changesAt":"08:00"},"after":{"startRule":"gestational_week","startWeek":38,"graceDays":14,"changesAt":"19:30"}}`))

	got := readPage(t, db, identityUID, "/api/practices/"+practiceID+"/activity")
	if len(got.Items) != 1 {
		t.Fatalf("Items = %d, want 1", len(got.Items))
	}
	var change struct {
		Before struct {
			StartWeek int `json:"startWeek"`
		} `json:"before"`
		After struct {
			StartWeek int `json:"startWeek"`
		} `json:"after"`
	}
	if err := json.Unmarshal(got.Items[0].Diff, &change); err != nil {
		t.Fatalf("the row's diff %q is not the rule's change: %v", got.Items[0].Diff, err)
	}
	if change.Before.StartWeek != 37 || change.After.StartWeek != 38 {
		t.Errorf("change = %+v, want week 37 to week 38", change)
	}
	facts := got.Items[0].Facts
	if facts == nil || facts.Kind != activity.DetailChange {
		t.Fatalf("facts = %+v, want a change", facts)
	}
	for side, want := range map[string]string{"before": "08:00", "after": "19:30"} {
		rule, _ := facts.Values[side].(map[string]any)
		if rule["changesAt"] != want {
			t.Errorf("%s changes at %v, want %s", side, rule["changesAt"], want)
		}
	}
}
