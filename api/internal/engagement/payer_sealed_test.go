package engagement_test

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/testdb"
)

func TestRecordSealedFact_RefusesAnEntryThatNamesNoRecordItOpens(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, "sealed-fact-owner", []string{"owner"}, "employee")
	_, engagementID := testdb.SeedNamedEngagement(t, db, practiceID, "Sealed Client", "sealed@example.com")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	defer func() { _ = tx.Rollback() }()

	err := engagement.RecordSealedFact(t.Context(), tx, practiceID, engagementID, activity.StaffActor(staffID), activity.ActionClaimSubmitted, map[string]any{"versionId": "v"})
	if err == nil {
		t.Fatal("a Claim entry with no claimId was recorded")
	}
}
