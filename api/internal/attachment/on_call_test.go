package attachment_test

import (
	"testing"

	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/testdb"
)

func TestGrantOnCall_QueuesTheOnCallNotice(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Grant on call")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "on-call-owner", []string{ownerRole}, employeeType)
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, "on-call-doula", []string{doulaRole}, employeeType)
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	tx := beginPracticeTx(t, db, practiceID)

	if err := attachment.GrantOnCall(t.Context(), tx, practiceID, engagementID, doulaID, ownerID); err != nil {
		t.Fatalf("grant: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	kinds := testdb.Scalar[string](t, db.Admin,
		`SELECT string_agg(kind::text, ',') FROM staff_notice_outbox WHERE recipient_staff_id = $1`, doulaID)
	if kinds != "on_call" {
		t.Fatalf("queued %q, want on_call alone", kinds)
	}
}
