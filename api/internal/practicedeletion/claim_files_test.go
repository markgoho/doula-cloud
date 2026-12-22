package practicedeletion_test

import (
	"encoding/json/v2"
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/testdb"
)

func seedReturnedFile(t *testing.T, db *testdb.DB, practiceID string) string {
	t.Helper()
	return testdb.Scalar[string](t, db.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents, raw)
		 VALUES ($1, 'remittance', '835-1', now(), '{"Claims": []}', '\x7b7d') RETURNING id`, practiceID)
}

func keptAsReceived(t *testing.T, db *testdb.DB, fileID string) bool {
	t.Helper()
	return testdb.Scalar[bool](t, db.Admin, `SELECT raw IS NOT NULL AND raw_erased_at IS NULL FROM claim_files WHERE id = $1`, fileID)
}

func TestWorker_FinalizeErasesReturnedClaimFilesEvenOfAClientErasedUnderAHold(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-finalize-claim-files")
	otherID, _ := newOwnedPractice(t, db, "owner-finalize-claim-files-other")
	clientID := seedClient(t, db, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`WITH erased AS (UPDATE clients SET given_name = 'Erased Client', email = NULL, erased_at = now(), erased_by_kind = 'staff', erased_by_staff_id = $2 WHERE id = $1 RETURNING id, practice_id)
		 INSERT INTO client_erasure_holds (client_id, practice_id, held_at, given_name) SELECT id, practice_id, now(), 'Ada' FROM erased`, clientID, staffID); err != nil {
		t.Fatalf("seed the held Client: %v", err)
	}
	file, foreign := seedReturnedFile(t, db, practiceID), seedReturnedFile(t, db, otherID)
	markPendingDeletion(t, db, practiceID, time.Now())
	if !keptAsReceived(t, db, file) {
		t.Fatal("the file was emptied before the Deletion was finalized")
	}

	runAct(t, db, practiceID, "finalize", &mail.FakeSender{})

	if keptAsReceived(t, db, file) {
		t.Error("the deleted Practice kept a returned file as received")
	}
	if !keptAsReceived(t, db, foreign) {
		t.Error("another Practice's returned file was emptied")
	}
	var scope struct {
		ClaimFilesErased int `json:"claimFilesErased"`
	}
	if err := json.Unmarshal([]byte(finalizedActivity(t, db, "diff::text", practiceID)), &scope); err != nil {
		t.Fatal(err)
	}
	if scope.ClaimFilesErased != 1 {
		t.Errorf("the finalized entry counts %d files, want 1", scope.ClaimFilesErased)
	}
}
