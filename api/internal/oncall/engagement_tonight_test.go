package oncall_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// #2755: the panel says who holds the birth tonight, by the roster's own
// rule.
func TestPanel_TonightNamesWhoHoldsTheBirth(t *testing.T) {
	e := newEnv(t, dueOn(octEighth))

	t.Run("a plain holder", func(t *testing.T) {
		got := e.panel().Tonight
		if got == nil || got.IsNobody || len(got.Holders) != 1 || got.Holders[0].StaffID != e.Doula.ID || got.Holders[0].CoveringFor != nil {
			t.Errorf("tonight = %+v, want the Doula alone", got)
		}
	})

	t.Run("a covering Doula", func(t *testing.T) {
		backup := e.backup()
		e.gapOn(e.Birth.ID, e.Doula.ID, "2026-10-01T22:00:00Z", "2026-10-02T10:00:00Z", backup.ID)
		got := e.panel().Tonight
		if got == nil || len(got.Holders) != 1 || got.Holders[0].StaffID != backup.ID || got.Holders[0].CoveringFor == nil {
			t.Fatalf("tonight = %+v, want the backup alone, covering", got)
		}
	})

	t.Run("nobody: a gap with nobody covering", func(t *testing.T) {
		e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE staff_id <> $1 AND engagement_id = $2`, e.Doula.ID, e.Birth.ID)
		e.Exec(`UPDATE engagement_coverage_gaps SET covering_staff_id = NULL`)
		got := e.panel().Tonight
		if got == nil || !got.IsNobody || len(got.Holders) != 0 {
			t.Errorf("tonight = %+v, want nobody", got)
		}
	})
}

// #3028: each Doula on the birth carries how many other births she holds
// tonight, by the same tonightOf, as a count and nothing more.
func TestPanel_CountsTheOtherBirthsEachDoulaHoldsTonight(t *testing.T) {
	e := newEnv(t, dueOn(octEighth))
	backup := e.backup()
	other := e.birthDue("Bea Both", octEighth, e.Doula)
	e.birthDue("Cy Cleared", octEighth, backup)
	e.birthDue("Di Distant", "2027-03-01", backup)
	e.birthDue("Ed Undated", "", backup)

	held := func() map[string]int {
		got := map[string]int{}
		for _, d := range e.panel().Doulas {
			got[d.StaffID] = *d.OtherBirthsTonight
		}
		return got
	}

	t.Run("a birth she is on call for tonight counts, one outside its days does not", func(t *testing.T) {
		got := held()
		if got[e.Doula.ID] != 1 || got[backup.ID] != 1 {
			t.Errorf("held = %v, want one each", got)
		}
	})

	t.Run("a gap of hers with nobody covering hands the other birth off", func(t *testing.T) {
		e.gapOn(other.ID, e.Doula.ID, "2026-10-01T22:00:00Z", "2026-10-02T10:00:00Z", "")
		if got := held()[e.Doula.ID]; got != 0 {
			t.Errorf("held = %d, want 0", got)
		}
	})

	t.Run("covering a gap on another birth counts", func(t *testing.T) {
		e.Exec(`UPDATE engagement_coverage_gaps SET covering_staff_id = $1`, backup.ID)
		if got := held()[backup.ID]; got != 2 {
			t.Errorf("held = %d, want 2", got)
		}
	})
}

// #3047: as on the roster, a contractor reads their own other births and not a
// colleague's.
func TestPanel_AContractorIsNotToldHowManyOtherBirthsAColleagueHolds(t *testing.T) {
	e := newEnv(t, dueOn(octEighth))
	contractor := fixture.Staff(t, e.DB, e.Practice, fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Birth.ID, contractor.ID)
	e.birthDue("Bea Both", octEighth, e.Doula)
	e.birthDue("Cy Contracted", octEighth, contractor)

	panel := reqtest.Expect[oncall.EngagementOnCall](t, http.MethodGet, e.panelURL(), http.StatusOK, e.As(contractor))
	if len(panel.Doulas) != 2 {
		t.Fatalf("doulas = %+v, want both on the birth", panel.Doulas)
	}
	for _, d := range panel.Doulas {
		own := d.StaffID == contractor.ID
		switch {
		case own && (d.OtherBirthsTonight == nil || *d.OtherBirthsTonight != 1):
			t.Errorf("own count = %v, want 1", d.OtherBirthsTonight)
		case !own && d.OtherBirthsTonight != nil:
			t.Errorf("a colleague's count = %d, want none", *d.OtherBirthsTonight)
		}
	}
}

func TestPanel_HasNoTonightOutsideTheBirthsDays(t *testing.T) {
	e := newEnv(t)

	if got := e.panel().Tonight; got != nil {
		t.Errorf("tonight = %+v, want none: the days start on the 9th", got)
	}
}
