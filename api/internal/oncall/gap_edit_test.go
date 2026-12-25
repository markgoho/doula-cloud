package oncall_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// gapEnv is the env with a backup on the birth and one uncovered gap
// already saved through the API.
type gapEnv struct {
	*env
	Backup fixture.StaffRecord
	GapID  string
}

func newGapEnv(t *testing.T) gapEnv {
	t.Helper()
	e := gapEnv{env: newEnv(t)}
	e.Backup = e.backup()
	e.GapID = e.recordGap(e.SignedIn, gapBody(e.Doula.ID, nil)).ID
	e.forgetNudges()
	return e
}

func (e gapEnv) gapURL() string { return e.gapsURL() + "/" + e.GapID }

func (e gapEnv) save(who reqtest.Option, body oncall.GapRequest) oncall.Gap {
	e.T.Helper()
	return reqtest.Expect[oncall.Gap](e.T, http.MethodPut, e.gapURL(), http.StatusOK, who, reqtest.JSON(body))
}

func TestUpdateGap_AddingCoverQueuesNothingAndIsRecorded(t *testing.T) {
	e := newGapEnv(t)
	e.Exec(`UPDATE coverage_gap_outbox SET status = 'sent', sent_at = now()`)

	gap := e.save(e.SignedIn, gapBody(e.Doula.ID, &e.Backup.ID))

	if gap.CoveringStaffID == nil || *gap.CoveringStaffID != e.Backup.ID {
		t.Fatalf("covering = %v, want the backup", gap.CoveringStaffID)
	}
	if n := e.count(`SELECT count(*) FROM coverage_gap_outbox WHERE gap_id = $1`, e.GapID); n != 1 || e.nudges() != 0 {
		t.Fatalf("adding cover queued: %d rows (want the original 1) and %d nudges (want 0)", n, e.nudges())
	}
	if got := e.activityActors("coverage_gap_updated"); len(got) != 1 || got[0] != e.Staff.ID {
		t.Fatalf("updated entries = %v, want one naming the Owner", got)
	}
}

func TestUpdateGap_CoverCanBeNamedOnceTheGapHasBegun(t *testing.T) {
	e := newGapEnv(t)
	e.moveTo(gapStart.Add(time.Hour))

	gap := e.save(e.SignedIn, gapBody(e.Doula.ID, &e.Backup.ID))

	if gap.CoveringStaffID == nil || *gap.CoveringStaffID != e.Backup.ID || !gap.StartsAt.Equal(gapStart) {
		t.Fatalf("gap = %+v, want the backup covering from the same start", gap)
	}
}

func TestUpdateGap_SavingItStillUncoveredQueuesAgain(t *testing.T) {
	e := newGapEnv(t)
	e.Exec(`UPDATE coverage_gap_outbox SET status = 'sent', sent_at = now()`)

	e.save(e.SignedIn, gapBody(e.Doula.ID, nil))

	if n := e.pendingNotices(e.GapID); n != 1 || e.nudges() != 1 {
		t.Fatalf("an uncovered save queued %d pending and %d nudges, want 1 and 1", n, e.nudges())
	}
}

func TestUpdateGap_TwoSavesBeforeTheMailGoesAreOneNotice(t *testing.T) {
	e := newGapEnv(t)

	e.save(e.SignedIn, gapBody(e.Doula.ID, nil))

	if n := e.pendingNotices(e.GapID); n != 1 || e.nudges() != 0 {
		t.Fatalf("a second save before the send left %d pending and %d nudges, want 1 and 0", n, e.nudges())
	}
}

// TestGapWrites_NoDoulaIsAFieldRefusal is #1916: the gap form opens with
// no Doula chosen, so a write that names none is refused against the
// Doula field in the page's own words -- for an Owner, and for a Doula,
// who would otherwise be told she may record a gap only for herself.
func TestGapWrites_NoDoulaIsAFieldRefusal(t *testing.T) {
	e := newGapEnv(t)

	tests := []struct {
		name   string
		who    reqtest.Option
		method string
		url    string
	}{
		{"an Owner records one", e.SignedIn, http.MethodPost, e.gapsURL()},
		{"an Owner edits one", e.SignedIn, http.MethodPut, e.gapURL()},
		{"a Doula records one", e.As(e.Doula), http.MethodPost, e.gapsURL()},
		{"a Doula edits her own", e.As(e.Doula), http.MethodPut, e.gapURL()},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := reqtest.Expect[refusal](t, tt.method, tt.url, http.StatusBadRequest, tt.who, reqtest.JSON(gapBody("", nil)))
			if got.Details["staffId"] != oncall.MsgStaffIDNeeded {
				t.Fatalf("details = %v, want staffId %q", got.Details, oncall.MsgStaffIDNeeded)
			}
		})
	}
	if n := e.count(`SELECT count(*) FROM engagement_coverage_gaps WHERE staff_id = $1`, e.Doula.ID); n != 1 {
		t.Fatalf("gaps = %d, want only the fixture's own", n)
	}
}

func TestUpdateGap_ADoulaCannotEditAColleaguesGap(t *testing.T) {
	e := newGapEnv(t)
	backup := e.As(e.Backup)

	reqtest.ExpectStatus(t, http.MethodPut, e.gapURL(), http.StatusForbidden, backup, reqtest.JSON(gapBody(e.Doula.ID, &e.Backup.ID)))
	reqtest.ExpectStatus(t, http.MethodDelete, e.gapURL(), http.StatusForbidden, backup)
}

func TestClearGap_ClearsOnceAndRecordsIt(t *testing.T) {
	e := newGapEnv(t)

	reqtest.ExpectStatus(t, http.MethodDelete, e.gapURL(), http.StatusNoContent, e.SignedIn)

	if n := e.count(`SELECT count(*) FROM engagement_coverage_gaps WHERE id = $1 AND cleared_by = $2 AND cleared_at IS NOT NULL`, e.GapID, e.Staff.ID); n != 1 {
		t.Fatal("the gap row was not cleared by the Owner; a clear must keep the row")
	}
	if got := e.activityActors("coverage_gap_cleared"); len(got) != 1 || got[0] != e.Staff.ID {
		t.Fatalf("cleared entries = %v, want one naming the Owner", got)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.gapURL(), http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPut, e.gapURL(), http.StatusNotFound, e.SignedIn, reqtest.JSON(gapBody(e.Doula.ID, nil)))
}

func TestGapWrites_TheEntryHoldsTheCoverAndTheTimeBeforeAndAfter(t *testing.T) {
	e := newGapEnv(t)
	later := gapEnd.Add(-time.Hour)
	changed := gapBody(e.Doula.ID, &e.Backup.ID)
	changed.EndsAt = &later
	e.save(e.SignedIn, changed)

	type side struct {
		StaffID         string    `json:"staffId"`
		CoveringStaffID *string   `json:"coveringStaffId"`
		StartsAt        time.Time `json:"startsAt"`
		EndsAt          time.Time `json:"endsAt"`
	}
	var diff struct{ Before, After side }
	raw := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = 'coverage_gap_updated'`)
	if err := json.Unmarshal([]byte(raw), &diff, json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	if diff.Before.CoveringStaffID != nil || !diff.Before.StartsAt.Equal(gapStart) || !diff.Before.EndsAt.Equal(gapEnd) {
		t.Errorf("before = %+v, want nobody covering the whole time", diff.Before)
	}
	if diff.After.CoveringStaffID == nil || *diff.After.CoveringStaffID != e.Backup.ID || !diff.After.EndsAt.Equal(later) {
		t.Errorf("after = %+v, want the backup covering until an hour earlier", diff.After)
	}
}
