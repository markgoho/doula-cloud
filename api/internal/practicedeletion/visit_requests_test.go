package practicedeletion_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/testdb"
)

func TestWorker_FinalizeEmptiesTheNoteOnAVisitRequestAndCancelsOneStillWaiting(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-finalize-visit-requests")
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	requestID := testdb.SeedVisitRequest(t, db, engagementID)
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE visit_requests SET note = 'Mornings, please' WHERE id = $1`, requestID); err != nil {
		t.Fatalf("write note: %v", err)
	}
	markPendingDeletion(t, db, practiceID, time.Now())

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	if note := testdb.Scalar[*string](t, db.Admin, `SELECT note FROM visit_requests WHERE id = $1`, requestID); note != nil {
		t.Fatalf("the request kept its note %q after its Client was erased", *note)
	}
	if state := testdb.Scalar[string](t, db.Admin, `SELECT state::text FROM visit_requests WHERE id = $1`, requestID); state != "canceled" {
		t.Fatalf("request is %s after erasure, want canceled", state)
	}
}
