package staffauth_test

import (
	"sync"
	"testing"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// #4319: a person is given the three free Credits once, ever.

func ledgerRowsAt(t *testing.T, db *testdb.DB, practiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM credit_ledger WHERE practice_id = $1`, practiceID)
}

func welcomeMailsFor(t *testing.T, db *testdb.DB, practiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM welcome_credits_outbox WHERE practice_id = $1`, practiceID)
}

func TestStartPracticeHandler_LeavingAndStartingAgainGrantsNothing(t *testing.T) {
	e := newStartPracticeEnv(t)
	first := e.startCreated(t, authntest.SeedSession(t, e.DB.App, strandedAccountUID), "NY")
	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT granted_to_staff_id::text FROM credit_ledger WHERE practice_id = $1`, first.PracticeID); got != first.StaffID {
		t.Fatalf("granted_to_staff_id = %q, want %q", got, first.StaffID)
	}
	if got := welcomeMailsFor(t, e.DB, first.PracticeID); got != 1 {
		t.Fatalf("welcome mails = %d, want 1", got)
	}

	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`DELETE FROM practice_memberships WHERE staff_id = $1`, first.StaffID); err != nil {
		t.Fatalf("leave the Practice: %v", err)
	}
	second := e.startCreated(t, authntest.SeedSession(t, e.DB.App, strandedAccountUID), "NY")

	if second.StaffID != first.StaffID || second.PracticeID == first.PracticeID {
		t.Fatalf("second = %+v, want the same person at a new Practice", second)
	}
	if got := ledgerRowsAt(t, e.DB, second.PracticeID); got != 0 {
		t.Fatalf("credit_ledger rows = %d, want 0", got)
	}
	if got := welcomeMailsFor(t, e.DB, second.PracticeID); got != 0 {
		t.Fatalf("welcome mails = %d, want 0", got)
	}

	_, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO credit_ledger (practice_id, origin, quantity, granted_to_staff_id) VALUES ($1, 'signup_bonus', 3, $2)`,
		second.PracticeID, first.StaffID)
	if !pgerr.IsUniqueViolation(err) {
		t.Fatalf("second grant err = %v, want a unique violation", err)
	}
}

// Two signups of one person with no Membership both get past the
// Membership check; only one may be granted.
func TestStartPracticeHandler_TwoStartsRacingGrantOnce(t *testing.T) {
	e := newStartPracticeEnv(t)
	staffID := testdb.SeedStaff(t, e.DB, strandedAccountUID)
	tokens := []string{
		authntest.SeedSession(t, e.DB.App, strandedAccountUID),
		authntest.SeedSession(t, e.DB.App, strandedAccountUID),
	}

	var wg sync.WaitGroup
	for _, token := range tokens {
		wg.Go(func() {
			resp := e.start(t, token, staffauth.SignupRequest{FirstName: jamieName, LastName: ownerLastName, WorkState: "NY"})
			_ = resp.Body.Close()
		})
	}
	wg.Wait()

	if got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM credit_ledger WHERE granted_to_staff_id = $1`, staffID); got != 1 {
		t.Fatalf("grants = %d, want 1", got)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM credit_ledger`); got != 1 {
		t.Fatalf("credit_ledger rows = %d, want 1", got)
	}
}
