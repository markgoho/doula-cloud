package staffnotice_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

type visitRequestFixture struct {
	fixture
	engagementID string
	requestID    string
}

func newVisitRequestFixture(t *testing.T) visitRequestFixture {
	t.Helper()
	f := newFixture(t)
	_, engagementID := testdb.SeedNamedEngagement(t, f.db, f.practiceID, adaezeFirstName+" "+adaezeFamilyName, "adaeze@example.com")
	testdb.SeedGrantedAttachment(t, f.db, engagementID, f.doulaID)
	return visitRequestFixture{fixture: f, engagementID: engagementID, requestID: testdb.SeedVisitRequest(t, f.db, engagementID)}
}

func (f visitRequestFixture) notice() staffnotice.Notice {
	return staffnotice.Notice{
		PracticeID:       f.practiceID,
		RecipientStaffID: f.doulaID,
		Kind:             staffnotice.KindVisitRequested,
		SubjectID:        f.requestID,
	}
}

func TestWorker_TellsADoulaAClientAskedForAVisitAndNamesNoOne(t *testing.T) {
	f := newVisitRequestFixture(t)
	// jscpd:ignore-start -- every kind's mail test queues one notice, runs the worker and reads one mail
	f.queue(t, f.notice())

	sent := requireMails(t, f.run(t, putOnNow), 1)

	link := appBaseURL + "/practices/" + f.practiceID + "/engagements/" + f.engagementID
	if sent[0].Subject != "A client asked for a visit on DoulaCloud" || !strings.Contains(sent[0].Text, "\n"+link+"\n") {
		t.Fatalf("mail = %q / %q, want the subject and the link %q on its own line", sent[0].Subject, sent[0].Text, link)
	}
	requireContentFree(t, sent[0].Subject+sent[0].Text)
	// jscpd:ignore-end
}

func TestWorker_SaysNothingOnceTheVisitRequestIsNoLongerWaiting(t *testing.T) {
	for name, change := range map[string]string{
		"canceled": `UPDATE visit_requests SET state = 'canceled', ended_at = now() WHERE id = $1`,
		"gone":     `DELETE FROM visit_requests WHERE id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newVisitRequestFixture(t)
			f.queue(t, f.notice())
			if _, err := f.db.Admin.ExecContext(t.Context(), change, f.requestID); err != nil {
				t.Fatalf("change: %v", err)
			}

			requireMails(t, f.run(t, putOnNow), 0)
		})
	}
}
