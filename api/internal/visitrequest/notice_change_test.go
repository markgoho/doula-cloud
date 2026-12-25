package visitrequest_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

const oneChanged = "A visit was changed"

// seedNight puts a Visit on the calendar with nobody told of it.
func (e *env) seedNight() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3) RETURNING id`, e.Engagement.ID, e.Staff.ID, farAhead)
}

// move plans the Visit days later than farAhead, or with no day where days is
// 0, and returns whether the Client was emailed.
func (e *env) move(visitID string, days int) bool {
	e.T.Helper()
	var req visit.ScheduleRequest
	if days != 0 {
		req.ScheduledAt = new(farAhead.AddDate(0, 0, days).Format(time.RFC3339))
	}
	return reqtest.Expect[visit.ScheduleResponse](e.T, http.MethodPatch, e.visitsURL()+"/"+visitID+"/schedule", http.StatusOK, e.SignedIn, reqtest.JSON(req)).ClientEmailed
}

// requireSent proves the worker sends exactly these subjects, to the Client,
// naming nothing.
func (e *env) requireSent(want ...string) {
	e.T.Helper()
	var got []string
	for _, msg := range e.sendDue() {
		requireContentFree(e.T, msg)
		if msg.To != e.Engagement.Client.Email {
			e.T.Fatalf("sent to %s, want the Client", msg.To)
		}
		got = append(got, msg.Subject)
	}
	if !slices.Equal(got, want) {
		e.T.Fatalf("sent %v, want %v", got, want)
	}
}

func TestChangeNotice_IsOneMailHoweverOftenTheVisitMovesFirst(t *testing.T) {
	for name, moves := range map[string][]int{
		"moved":                  {1},
		"moved twice":            {1, 2},
		"day cleared":            {0},
		"moved and then cleared": {1, 0},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached())
			visitID := e.seedNight()

			for _, days := range moves {
				if !e.move(visitID, days) {
					t.Fatal("the answer says the Client was not emailed")
				}
			}

			e.requireSent(oneChanged)
			e.requireSent()
		})
	}
}

// Once a mail has gone, the next change has one of its own. A Visit given a day
// after having none reads as an added one.
func TestChangeNotice_AChangeAfterTheMailWentSendsAnother(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	visitID := e.seedNight()
	for _, c := range []struct {
		days    int
		subject string
	}{{1, oneChanged}, {2, oneChanged}, {0, oneChanged}, {3, oneAdded}} {
		e.move(visitID, c.days)
		e.requireSent(c.subject)
	}
}

func TestChangeNotice_AnAddedVisitsOwnMailCoversAMoveBeforeItGoes(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	visitID := e.addNights(1)[0]

	if !e.move(visitID, 1) {
		t.Fatal("the answer says the Client was not emailed")
	}

	e.requireSent(oneAdded)
}

// The mail about an added Visit doesn't go once it has no day, so clearing
// the day before then emails nobody, and the answer says so.
func TestChangeNotice_AnAddedVisitClearedBeforeItsMailGoesEmailsNobody(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	visitID := e.addNights(1)[0]

	if e.move(visitID, 0) {
		t.Fatal("the answer says the Client was emailed")
	}

	e.requireSent()
}

func TestChangeNotice_AVisitThatIsOverWhenItsMailIsDueIsSkipped(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	visitID := e.seedNight()
	e.move(visitID, 1)
	e.Exec(`UPDATE visits SET scheduled_at = now() - interval '1 day' WHERE id = $1`, visitID)

	e.requireSent()

	if got := testdb.Scalar[string](t, e.DB.Admin, setStatus, e.Engagement.ID); got != skipped {
		t.Fatalf("row is %s, want skipped", got)
	}
}

func TestChangeNotice_AnAnswersOwnMailCoversAMoveBeforeItGoes(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	made := e.addVisit(e.ask(oneDay()).ID)
	if !made.ClientEmailed {
		t.Fatal("answering a request says the Client was not emailed")
	}

	if !e.move(made.VisitID, 1) || !e.move(made.VisitID, 0) {
		t.Fatal("the answer says the Client was not emailed")
	}

	e.requireSent(oneAdded)
}

func TestChangeNotice_AClientNoEmailReachesIsNotQueued(t *testing.T) {
	for name, unreach := range map[string]string{
		noWayIn:             endPortalAccess,
		noAddress:           removeAddress,
		"a blocked address": `INSERT INTO email_suppressions (address, cause) SELECT lower(email), 'bounce' FROM clients WHERE id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached())
			visitID := e.seedNight()
			e.Exec(unreach, e.Engagement.Client.ID)

			if e.move(visitID, 1) {
				t.Fatal("the answer says the Client was emailed")
			}
			if n := e.count(`SELECT count(*) FROM visit_request_notice_outbox WHERE engagement_id = $1`, e.Engagement.ID); n != 0 {
				t.Fatalf("queued %d, want none", n)
			}
		})
	}
}
