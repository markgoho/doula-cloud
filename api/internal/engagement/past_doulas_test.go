package engagement_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// seedEndedAttachment puts staffID on the Engagement from attachedAt and
// ends it for reason, as completion (or a take-off) writes it.
func seedEndedAttachment(t *testing.T, e *env, staffID, attachedAt, reason string) {
	t.Helper()
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, attached_at)
		 VALUES ($1, $2, 'granted', $2, $3::timestamptz)`, e.Engagement.ID, staffID, attachedAt)
	e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = $3::attachment_ending
		 WHERE engagement_id = $1 AND staff_id = $2 AND ended_at IS NULL`, e.Engagement.ID, staffID, reason)
}

// #2755: a completed Engagement names the Doulas whose Attachments ended with
// the work, by family name as Contracts does, and nobody who left before it.
func TestDetailHandler_CompletedEngagementNamesItsPastDoulas(t *testing.T) {
	e := newEnv(t, withEngagement(fixture.Status(fixture.StatusCompleted)))
	first := e.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman"))
	second := e.Colleague(fixture.Doula(), fixture.StaffName("Lena Vasquez"))
	droppedOut := e.Colleague(fixture.Doula())
	seedEndedAttachment(t, e, first.ID, "2026-05-01T12:00:00Z", "engagement_completed")
	seedEndedAttachment(t, e, second.ID, "2026-06-01T12:00:00Z", "engagement_completed")
	seedEndedAttachment(t, e, droppedOut.ID, "2026-04-01T12:00:00Z", "dropped_out")

	d := e.detail()

	if want := []string{first.Name, second.Name}; !slices.Equal(d.PastDoulas, want) {
		t.Fatalf("pastDoulas = %v, want %v, by family name and without the Doula who dropped out", d.PastDoulas, want)
	}
	if len(d.Doulas) != 0 {
		t.Errorf("doulas = %+v, want none: completion ended every Attachment", d.Doulas)
	}
}

func TestDetailHandler_PastDoulaWhoseLoginIsGoneReadsAsAFormerColleague(t *testing.T) {
	e := newEnv(t, withEngagement(fixture.Status(fixture.StatusCompleted)))
	gone := e.Colleague(fixture.Doula())
	seedEndedAttachment(t, e, gone.ID, "2026-05-01T12:00:00Z", "engagement_completed")
	testdb.EndMembership(t, e.DB, e.Practice.ID, gone.ID, gone.ID)
	testdb.RedactDeletedLogin(t, e.DB, gone.ID)

	if d := e.detail(); !slices.Equal(d.PastDoulas, []string{activity.DepartedStaffName}) {
		t.Fatalf("pastDoulas = %v, want %q", d.PastDoulas, activity.DepartedStaffName)
	}
}

func TestDetailHandler_PastDoulasAreOnACompletedEngagementOnly(t *testing.T) {
	e := newEnv(t, withEngagement(fixture.Status(fixture.StatusActive)))
	seedEndedAttachment(t, e, e.Colleague(fixture.Doula()).ID, "2026-05-01T12:00:00Z", "engagement_completed")

	if d := e.detail(); len(d.PastDoulas) != 0 {
		t.Fatalf("pastDoulas = %v, want none on an Engagement that is not completed", d.PastDoulas)
	}
}
