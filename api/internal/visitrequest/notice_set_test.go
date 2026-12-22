package visitrequest_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
	"doula-cloud/api/internal/visitrequest"
)

const setStatus = `SELECT status::text FROM visit_request_notice_outbox WHERE engagement_id = $1`

// farAhead is a night no real clock reaches: the worker reads the real one.
var farAhead = time.Date(2090, 1, 1, 22, 0, 0, 0, time.UTC)

// addNights adds count Visits in one act and returns their ids.
func (e *env) addNights(count int) []string {
	e.T.Helper()
	var req visit.BatchRequest
	for day := range count {
		req.Visits = append(req.Visits, visit.BatchVisit{ScheduledAt: new(farAhead.AddDate(0, 0, day).Format(time.RFC3339))})
	}
	made := reqtest.Expect[visit.BatchResponse](e.T, http.MethodPost, e.visitsURL()+"/batch", http.StatusCreated, e.SignedIn, reqtest.JSON(req))
	ids := make([]string, 0, count)
	for _, v := range made.Visits {
		ids = append(ids, v.VisitID)
	}
	return ids
}

const (
	oneAdded = "A visit was added for you"
	skipped  = "skipped"
)

func (e *env) sendDue() []mail.Message {
	e.T.Helper()
	sender := &mail.FakeSender{}
	e.drain(visitrequest.NewWorker(mailer(sender)))
	return sender.Sent()
}

func TestSetNotice_IsOneMailThatNamesNothing(t *testing.T) {
	for _, c := range []struct {
		count   int
		subject string
	}{{1, oneAdded}, {12, "Visits were added for you"}} {
		e := newEnv(t, fixture.Attached())
		e.addNights(c.count)

		sent := e.sendDue()

		if len(sent) != 1 || sent[0].To != e.Engagement.Client.Email || sent[0].Subject != c.subject {
			t.Fatalf("%d Visits sent %+v, want one %q", c.count, sent, c.subject)
		}
		requireContentFree(t, sent[0])
		if !strings.Contains(sent[0].Text, c.subject+".") || !strings.Contains(sent[0].Text, appBaseURL+"/portal/engagements/"+e.Engagement.ID) {
			t.Fatalf("mail = %q, want the line and the link to her care", sent[0].Text)
		}
		if again := e.sendDue(); len(again) != 0 {
			t.Fatalf("sent %d more on the next drain", len(again))
		}
	}
}

// The notice speaks of the Visits as they are when it is sent.
func TestSetNotice_ReadsTheVisitsAsTheyStandWhenItIsSent(t *testing.T) {
	const (
		unset = `UPDATE visits SET scheduled_at = NULL WHERE id = $1`
		past  = `UPDATE visits SET scheduled_at = now() - interval '1 day' WHERE id = $1`
		move  = `UPDATE visits SET scheduled_at = scheduled_at + interval '3 days' WHERE id = $1`
	)
	for name, c := range map[string]struct {
		change  [2]string
		subject string
		status  string
	}{
		"both moved":                  {[2]string{move, move}, "Visits were added for you", "sent"},
		"one cleared":                 {[2]string{unset, move}, oneAdded, "sent"},
		"both cleared":                {[2]string{unset, unset}, "", skipped},
		"one cleared and one is past": {[2]string{unset, past}, "", skipped},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached())
			for i, id := range e.addNights(2) {
				e.Exec(c.change[i], id)
			}

			sent := e.sendDue()

			if c.subject == "" && len(sent) != 0 || c.subject != "" && (len(sent) != 1 || sent[0].Subject != c.subject) {
				t.Fatalf("sent = %+v, want %q", sent, c.subject)
			}
			if got := testdb.Scalar[string](t, e.DB.Admin, setStatus, e.Engagement.ID); got != c.status {
				t.Fatalf("row is %s, want %s", got, c.status)
			}
		})
	}
}

// A Client who cannot be reached, erased among them, is dead-lettered where it
// can be counted, never dropped.
func TestSetNotice_AClientItCannotReachIsDeadLettered(t *testing.T) {
	for name, remove := range map[string]string{
		"no way into the portal": `DELETE FROM client_portal_users WHERE client_id = $1`,
		"no address on file":     `UPDATE clients SET email = NULL WHERE id = $1`,
		"erased":                 "",
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached())
			e.addNights(2)
			if remove == "" {
				fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
			} else {
				e.Exec(remove, e.Engagement.Client.ID)
			}

			if sent := e.sendDue(); len(sent) != 0 {
				t.Fatalf("sent %+v to a Client it could not reach", sent)
			}
			if got := testdb.Scalar[string](t, e.DB.Admin, setStatus, e.Engagement.ID); got != "dead_lettered" {
				t.Fatalf("row is %s, want dead_lettered", got)
			}
		})
	}
}

// A row names its Engagement, and each Practice's Client gets her own
// Practice's link and nothing of the other's. A Visit id from elsewhere counts
// for nothing.
func TestSetNotice_StaysWithItsOwnPracticeAndClient(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	hers := e.addNights(2)
	other := testdb.SeedPractice(t, e.DB, "Another Practice")
	otherClient, otherEngagement := testdb.SeedNamedEngagement(t, e.DB, other, "Robin", "robin@example.com")
	testdb.SeedPortalUser(t, e.DB, "uid-robin", otherClient)
	queue := `INSERT INTO visit_request_notice_outbox (practice_id, engagement_id, visit_ids, next_attempt_at, created_at) VALUES ($1, $2, $3::uuid[], now(), now())`
	e.Exec(queue, other, otherEngagement, hers)

	sent := e.sendDue()

	if len(sent) != 1 || sent[0].To != e.Engagement.Client.Email || !strings.Contains(sent[0].Text, e.Engagement.ID) {
		t.Fatalf("sent = %+v, want one, to the Client whose Visits they are", sent)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, setStatus, otherEngagement); got != skipped {
		t.Fatalf("the other Practice's row is %s, want skipped", got)
	}
}

func TestSetNotice_ARowIsAboutARequestOrASetAndNeverBothOrNeither(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	visitID := e.addNights(1)[0]
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	for name, c := range map[string]struct {
		request, engagement *string
		visits              []string
	}{
		"both":          {&requestID, &e.Engagement.ID, []string{visitID}},
		"neither":       {nil, nil, nil},
		"no Visits":     {nil, &e.Engagement.ID, []string{}},
		"Visits unset":  {nil, &e.Engagement.ID, nil},
		"no Engagement": {nil, nil, []string{visitID}},
	} {
		_, err := e.DB.Admin.ExecContext(t.Context(),
			`INSERT INTO visit_request_notice_outbox (practice_id, request_id, engagement_id, visit_ids, next_attempt_at, created_at)
			 VALUES ($1, $2, $3, $4::uuid[], now(), now())`, e.Practice.ID, c.request, c.engagement, c.visits)
		if err == nil || !strings.Contains(err.Error(), "visit_request_notice_outbox_one_subject") {
			t.Errorf("%s: err = %v, want the check's refusal", name, err)
		}
	}
}
