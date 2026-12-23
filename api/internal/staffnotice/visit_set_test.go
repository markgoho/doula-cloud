package staffnotice_test

import (
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

type visitSetFixture struct {
	putOnFixture
	visitIDs []string
}

// Three Visits put on the employee at once, a night apart from the night
// after putOnNow, each eight hours long.
func newVisitSetFixture(t *testing.T) visitSetFixture {
	t.Helper()
	f := visitSetFixture{putOnFixture: newPutOnFixture(t)}
	for day := 1; day <= 3; day++ {
		start := putOnNow.AddDate(0, 0, day)
		f.visitIDs = append(f.visitIDs, testdb.Scalar[string](t, f.db.Admin,
			`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4) RETURNING id::text`,
			f.engagementID, f.employeeID, start, start.Add(8*time.Hour)))
	}
	f.queue(t, staffnotice.Notice{
		PracticeID: f.practiceID, RecipientStaffID: f.employeeID, Kind: staffnotice.KindVisitReassignedTo,
		SubjectID: f.visitIDs[0], TriggeredBy: f.ownerID, VisitIDs: f.visitIDs,
	})
	return f
}

func (f visitSetFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

func (f visitSetFixture) reassign(t *testing.T, visits ...int) {
	t.Helper()
	for _, i := range visits {
		f.exec(t, `UPDATE visits SET staff_id = $2 WHERE id = $1`, f.visitIDs[i], f.doulaID)
	}
}

func (f visitSetFixture) cancel(t *testing.T, visits ...int) {
	t.Helper()
	for _, i := range visits {
		f.exec(t, `UPDATE visits SET scheduled_at = NULL, scheduled_end_at = NULL WHERE id = $1`, f.visitIDs[i])
	}
}

// #4051: the one mail about a set is about the soonest Visit still the
// Doula's and still to come when it is sent.
func TestWorker_ASetsMailIsAboutTheSoonestStillTheirs(t *testing.T) {
	cases := map[string]struct {
		change func(t *testing.T, f visitSetFixture)
		sentAt time.Time
		want   int
	}{
		"nothing changed":        {func(*testing.T, visitSetFixture) {}, putOnNow, 0},
		"the soonest reassigned": {func(t *testing.T, f visitSetFixture) { f.reassign(t, 0) }, putOnNow, 1},
		"the soonest canceled":   {func(t *testing.T, f visitSetFixture) { f.cancel(t, 0) }, putOnNow, 1},
		"the soonest deleted": {func(t *testing.T, f visitSetFixture) {
			f.exec(t, `DELETE FROM visits WHERE id = $1`, f.visitIDs[0])
		}, putOnNow, 1},
		"the soonest moved past the next": {func(t *testing.T, f visitSetFixture) {
			f.exec(t, `UPDATE visits SET scheduled_at = $2, scheduled_end_at = NULL WHERE id = $1`, f.visitIDs[0], putOnNow.AddDate(0, 0, 9))
		}, putOnNow, 1},
		"the soonest going on":  {func(*testing.T, visitSetFixture) {}, putOnNow.AddDate(0, 0, 1).Add(7 * time.Hour), 0},
		"the soonest over":      {func(*testing.T, visitSetFixture) {}, putOnNow.AddDate(0, 0, 1).Add(8 * time.Hour), 1},
		"only the last is left": {func(t *testing.T, f visitSetFixture) { f.reassign(t, 0); f.cancel(t, 1) }, putOnNow, 2},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := newVisitSetFixture(t)
			tc.change(t, f)

			sent := requireMails(t, f.run(t, tc.sentAt), 1)[0]

			link := appBaseURL + "/practices/" + f.practiceID + "/engagements/" + f.engagementID + "#visit-" + f.visitIDs[tc.want]
			if sent.Subject != "You've been added to a visit on DoulaCloud" || !strings.Contains(sent.Text, "\n"+link+"\n") {
				t.Fatalf("mail = %q / %q, want the link %q", sent.Subject, sent.Text, link)
			}
		})
	}
}

func TestWorker_ASetWithNoVisitLeftMailsNothing(t *testing.T) {
	cases := map[string]struct {
		change func(t *testing.T, f visitSetFixture)
		sentAt time.Time
	}{
		"all reassigned":                     {func(t *testing.T, f visitSetFixture) { f.reassign(t, 0, 1, 2) }, putOnNow},
		"all canceled":                       {func(t *testing.T, f visitSetFixture) { f.cancel(t, 0, 1, 2) }, putOnNow},
		"some reassigned, the rest canceled": {func(t *testing.T, f visitSetFixture) { f.reassign(t, 0); f.cancel(t, 1, 2) }, putOnNow},
		"all over":                           {func(*testing.T, visitSetFixture) {}, putOnNow.AddDate(0, 0, 4)},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := newVisitSetFixture(t)
			tc.change(t, f)

			requireMails(t, f.run(t, tc.sentAt), 0)

			if status := testdb.Scalar[string](t, f.db.Admin, `SELECT status::text FROM staff_notice_outbox WHERE subject_id = $1`, f.visitIDs[0]); status != statusSkipped {
				t.Fatalf("status = %s, want skipped", status)
			}
		})
	}
}
