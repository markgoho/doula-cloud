package supportperson_test

import (
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/supportperson"
	"doula-cloud/api/internal/testdb"
)

// TestEndForSubstitution_EndsTheSharingPerson is what the Client's own access
// ending takes with it (#4318).
func TestEndForSubstitution_EndsTheSharingPerson(t *testing.T) {
	e := newEnv(t)
	person := fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", true)
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))

	ended, err := supportperson.EndForSubstitution(t.Context(), tx, []string{e.Engagement.ID}, time.Now())
	if err != nil {
		t.Fatalf("end: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	if !slices.Equal(ended, []string{e.Engagement.ID}) {
		t.Errorf("ended on %v, want %s", ended, e.Engagement.ID)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT state || '/' || removed_by FROM support_people WHERE id = $1`, person.ID); got != "removed/substitution" {
		t.Errorf("row = %q", got)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM portal_accounts WHERE identifier = $1`, person.PortalUID); n != 0 {
		t.Error("a login that reaches nothing was kept")
	}
}
