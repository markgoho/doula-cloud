package practicedeletion_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/testdb"
)

// startByOperator is what ops' deletion act does in the database: the same
// request an Owner's Deletion makes, naming an operator act.
func startByOperator(t *testing.T, db *testdb.DB, practiceID string) (actID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE practices SET for_testing = true WHERE id = $1`, practiceID); err != nil {
		t.Fatalf("mark for testing: %v", err)
	}
	actID = testdb.SeedOperatorAct(t, db, "Mark Goho")
	now := time.Now().UTC()
	finalizeAt, reminderAt := practicedeletion.Schedule(now)
	if started := testdb.Scalar[bool](t, db.Ops, `SELECT ops_start_practice_deletion($1, $2, $3, $4, $5)`,
		practiceID, actID, now, finalizeAt, reminderAt); !started {
		t.Fatal("the operator's deletion did not start")
	}
	return actID
}

func TestWorker_FinalizesADeletionAnOperatorStarted(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-operator-deletion")
	startByOperator(t, db, practiceID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practice_deletion_outbox SET next_attempt_at = now() - interval '1 minute' WHERE practice_id = $1 AND act = 'finalize'`, practiceID); err != nil {
		t.Fatalf("make finalize due: %v", err)
	}

	runWorker(t, db, newTestWorker(&mail.FakeSender{}))

	if practiceDeletedAt(t, db, practiceID) == nil {
		t.Error("the Practice is not deleted")
	}
}

func TestRestoreHandler_RestoresADeletionAnOperatorStarted(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	actID := startByOperator(t, e.DB, e.Practice.ID)

	e.restore()

	if got := testdb.Scalar[*string](t, e.DB.Admin,
		`SELECT deletion_requested_by_operator_act_id::text FROM practices WHERE id = $1`, e.Practice.ID); got != nil {
		t.Errorf("operator act %s still on the restored Practice (%s)", actID, *got)
	}
}

func TestWorker_FinalizeKeepsAnOperatorActivityRowAndTheActItPointsAt(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "owner-finalize-operator", []string{ownerRole}, "employee")
	actID := testdb.SeedOperatorActivity(t, db, practiceID, activity.SubjectPractice, practiceID, "founding_grant_issued", "Mark Goho",
		time.Date(2026, 10, 30, 14, 0, 0, 0, time.UTC))
	markPendingDeletion(t, db, practiceID, time.Now())

	seedOutboxRow(t, db, practiceID, "finalize", time.Now().Add(-time.Minute))
	runWorker(t, db, newTestWorker(&mail.FakeSender{}))

	var deleted bool
	if err := db.Admin.QueryRowContext(t.Context(), `SELECT deleted_at IS NOT NULL FROM practices WHERE id = $1`, practiceID).Scan(&deleted); err != nil || !deleted {
		t.Fatalf("practice deleted = %v, err %v, want finalized", deleted, err)
	}
	var activityRows, actRows int
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM activity WHERE practice_id = $1 AND actor_kind = 'operator' AND actor_operator_act_id = $2`, practiceID, actID,
	).Scan(&activityRows); err != nil {
		t.Fatalf("count activity: %v", err)
	}
	if err := db.Ops.QueryRowContext(t.Context(), `SELECT count(*) FROM operator_acts WHERE id = $1`, actID).Scan(&actRows); err != nil {
		t.Fatalf("count operator_acts: %v", err)
	}
	if activityRows != 1 || actRows != 1 {
		t.Fatalf("after finalization: %d operator activity rows, %d operator_acts rows; want 1 and 1", activityRows, actRows)
	}
}
