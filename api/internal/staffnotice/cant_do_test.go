package staffnotice_test

import (
	"database/sql"
	"strings"
	"testing"

	"doula-cloud/api/internal/staffnotice"
)

const ownerAddress = "uid-owner@example.com"

type cantDoFixture struct {
	putOnFixture
	requestID string
}

func newCantDoFixture(t *testing.T) cantDoFixture {
	t.Helper()
	f := newPutOnFixture(t)
	var requestID string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO cant_do_requests (practice_id, engagement_id, staff_id, reason, created_at)
		 VALUES ($1, $2, $3, 'my own surgery', now()) RETURNING id`,
		f.practiceID, f.engagementID, f.employeeID,
	).Scan(&requestID); err != nil {
		t.Fatalf("seed request: %v", err)
	}
	return cantDoFixture{putOnFixture: f, requestID: requestID}
}

func (f cantDoFixture) notice(recipient string, kind staffnotice.Kind) staffnotice.Notice {
	return staffnotice.Notice{
		PracticeID: f.practiceID, RecipientStaffID: recipient, Kind: kind,
		SubjectID: f.requestID, TriggeredBy: f.ownerID,
	}
}

func (f cantDoFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

func (f cantDoFixture) decide(t *testing.T, status string) {
	t.Helper()
	f.exec(t, `UPDATE cant_do_requests SET status = $2::cant_do_request_status, decided_by = $3, decided_at = now() WHERE id = $1`,
		f.requestID, status, f.ownerID)
}

func TestWorker_MailsTheCantDoRequestAndTheKeepOn(t *testing.T) {
	cases := map[string]struct {
		kind           staffnotice.Kind
		status, to     string
		subject, words string
	}{
		"asked, to the owner": {
			staffnotice.KindCantDoAsked, "open", ownerAddress,
			"A doula can't do one of your clients on DoulaCloud", "The doula stays on until you answer.",
		},
		"kept on, to the doula": {
			staffnotice.KindCantDoKeptOn, "kept_on", employeeUID + "@example.com",
			"You've been kept on a client on DoulaCloud", "you've been kept on",
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := newCantDoFixture(t)
			recipient := f.ownerID
			if tc.status != "open" {
				f.decide(t, tc.status)
				recipient = f.employeeID
			}
			f.queue(t, f.notice(recipient, tc.kind))

			msg := requireMails(t, f.run(t, putOnNow), 1)[0]

			if msg.To != tc.to || msg.Subject != tc.subject {
				t.Fatalf("to = %q subject = %q", msg.To, msg.Subject)
			}
			link := appBaseURL + "/practices/" + f.practiceID + "/engagements/" + f.engagementID
			if !strings.Contains(msg.Text, tc.words) || !strings.Contains(msg.Text, "\n"+link+"\n") {
				t.Fatalf("text = %q", msg.Text)
			}
			for _, named := range []string{adaezeFirstName, adaezeFamilyName, practiceNamed, "surgery", employeeUID} {
				if strings.Contains(msg.Subject+msg.Text, named) {
					t.Fatalf("mail names %q: %q", named, msg.Text)
				}
			}
		})
	}
}

func TestWorker_MailsNothingOnceTheCantDoRequestHasMovedOn(t *testing.T) {
	cases := map[string]struct {
		kind    staffnotice.Kind
		toDoula bool
		change  func(t *testing.T, f cantDoFixture)
	}{
		"asked, but taken back": {staffnotice.KindCantDoAsked, false, func(t *testing.T, f cantDoFixture) { f.decide(t, "taken_back") }},
		"asked, but answered":   {staffnotice.KindCantDoAsked, false, func(t *testing.T, f cantDoFixture) { f.decide(t, "removed") }},
		"asked, but the recipient is no longer an owner or admin": {
			staffnotice.KindCantDoAsked, false,
			func(t *testing.T, f cantDoFixture) {
				f.exec(t, `UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id = $1`, f.ownerID)
			},
		},
		"kept on, but removed since": {
			staffnotice.KindCantDoKeptOn, true,
			func(t *testing.T, f cantDoFixture) {
				f.decide(t, "kept_on")
				f.exec(t, `UPDATE engagement_attachments SET ended_at = now(), ended_by = $1, ended_reason = 'taken_off'`, f.ownerID)
			},
		},
		"the request is gone": {
			staffnotice.KindCantDoAsked, false,
			func(t *testing.T, f cantDoFixture) { f.exec(t, `DELETE FROM cant_do_requests`) },
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := newCantDoFixture(t)
			recipient := f.ownerID
			if tc.toDoula {
				recipient = f.employeeID
			}
			f.queue(t, f.notice(recipient, tc.kind))
			tc.change(t, f)

			requireMails(t, f.run(t, putOnNow), 0)
		})
	}
}

func TestQueueCantDo_QueuesForEachOwnerAndAdminButTheAsker(t *testing.T) {
	f := newCantDoFixture(t)
	f.inTx(t, func(tx *sql.Tx) error {
		return staffnotice.QueueCantDo(t.Context(), tx, f.practiceID, f.requestID, f.employeeID)
	})

	if msg := requireMails(t, f.run(t, putOnNow), 1)[0]; msg.To != ownerAddress {
		t.Fatalf("to = %q", msg.To)
	}
}

func (f cantDoFixture) inTx(t *testing.T, write func(*sql.Tx) error) {
	t.Helper()
	tx, err := f.db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := write(tx); err != nil {
		t.Fatalf("write: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}
