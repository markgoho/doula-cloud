package activity_test

import (
	"encoding/json/jsontext"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestRecord_SealedFromChecksTheDiffAsItReadBeforeSealing(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	staff := fixture.Staff(t, db, p)
	entry := activity.Entry{
		PracticeID:  p.ID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   staff.ID,
		Action:      string(activity.ActionClaimSubmitted),
		Diff:        jsontext.Value(`{"v":1,"enc":"abc"}`),
		Actor:       activity.StaffActor(staff.ID),
	}
	if err := record(t, db.Admin, entry); err == nil {
		t.Fatal("a sealed entry with nothing to check was written")
	}
	if err := record(t, db.Admin, entry, activity.SealedFrom(jsontext.Value(`{}`))); err == nil {
		t.Fatal("a sealed entry naming no Claim was written")
	}
	if err := record(t, db.Admin, entry, activity.SealedFrom(jsontext.Value(`{"claimId":"c"}`))); err != nil {
		t.Fatalf("record: %v", err)
	}
}
