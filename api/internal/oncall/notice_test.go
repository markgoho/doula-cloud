package oncall_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

// #4357: the mail to a Doula someone else put on call, named as cover, or
// whose on-call days they changed.

const (
	putOnCallSubject  = "You've been put on call on DoulaCloud"
	onCallDaysSubject = "Your on-call days changed on DoulaCloud"
	noticeAppURL      = "https://app.example.test"
	noticeSecret      = "worker-secret-test"
)

// drainNotices runs the Staff-notice worker once, after any hold.
func (e *env) drainNotices() []mail.Message {
	e.T.Helper()
	sender := &mail.FakeSender{}
	worker := staffnotice.NewWorker(outbox.Mailer{
		Sender: sender, Now: func() time.Time { return sceneNow.Add(2 * time.Minute) }, AppBaseURL: noticeAppURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "support@mg.example.test",
	})
	srv := httptest.NewServer(outbox.ProcessHandler(e.DB.App, worker, internalauth.FromSecret(noticeSecret), outbox.NotificationDoor))
	e.T.Cleanup(srv.Close)
	reqtest.ExpectStatus(e.T, http.MethodPost, srv.URL, http.StatusOK, reqtest.Header("X-Internal-Secret", noticeSecret))
	return sender.Sent()
}

// requireNotice wants one mail, to who, with subject, linking to the birth,
// and naming nobody and no day.
func (e *env) requireNotice(sent []mail.Message, who fixture.StaffRecord, subject string) {
	e.T.Helper()
	if len(sent) != 1 {
		e.T.Fatalf("sent %d mails, want 1: %+v", len(sent), sent)
	}
	msg := sent[0]
	address := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT email FROM staff WHERE id = $1`, who.ID)
	if msg.To != address || msg.Subject != subject {
		e.T.Fatalf("mail = %q to %q, want %q to %q", msg.Subject, msg.To, subject, address)
	}
	link := noticeAppURL + "/practices/" + e.Practice.ID + "/engagements/" + e.Birth.ID + "#on-call"
	if !strings.Contains(msg.Text, "\n"+link+"\n") {
		e.T.Fatalf("text = %q, want the link %q on its own line", msg.Text, link)
	}
	for _, named := range []string{"Ada", "Whitfield", "Maya", "Primary", "Test Practice", "Oct", "2026-"} {
		if strings.Contains(msg.Subject+strings.Replace(msg.Text, link, "", 1), named) {
			e.T.Fatalf("mail names %q: %q / %q", named, msg.Subject, msg.Text)
		}
	}
}

func (e *env) requireNoNotice() {
	e.T.Helper()
	if sent := e.drainNotices(); len(sent) != 0 {
		e.T.Fatalf("sent %+v, want nothing", sent)
	}
}

func (e *env) noticeRows() int {
	e.T.Helper()
	return e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'on_call'`)
}

func (e *env) coveredGap(cover fixture.StaffRecord) oncall.Gap {
	e.T.Helper()
	return e.recordGap(e.SignedIn, gapBody(e.Doula.ID, &cover.ID))
}

func (e *env) contractorOnBirth() fixture.StaffRecord {
	e.T.Helper()
	who := fixture.Staff(e.T, e.DB, e.Practice, fixture.StaffName("Cora Contract"), fixture.Contractor())
	testdb.SeedGrantedAttachment(e.T, e.DB, e.Birth.ID, who.ID)
	return who
}

func TestNotice_NamingACoverMailsThatDoulaOnce(t *testing.T) {
	cases := map[string]func(*env) fixture.StaffRecord{
		"an employee":  (*env).backup,
		"a contractor": (*env).contractorOnBirth,
	}
	for name, cover := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			who := cover(e)

			e.coveredGap(who)

			e.requireNotice(e.drainNotices(), who, putOnCallSubject)
		})
	}
}

func TestNotice_YourOwnPressIsNotMailedToYou(t *testing.T) {
	e := newEnv(t)
	testdb.SeedGrantedAttachment(t, e.DB, e.Birth.ID, e.Staff.ID)

	e.recordGap(e.SignedIn, gapBody(e.Doula.ID, &e.Staff.ID))
	e.saveDays(oncall.DoulaDays{StaffID: e.Staff.ID, Stretches: []oncall.Stretch{oneDay(octFifteen)}})

	if n := e.noticeRows(); n != 0 {
		t.Fatalf("queued %d on-call notices, want none", n)
	}
}

func TestNotice_ASaveThatKeepsTheCoverIsNotMailedAgain(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	gap := e.coveredGap(backup)
	e.requireNotice(e.drainNotices(), backup, putOnCallSubject)

	reqtest.ExpectStatus(t, http.MethodPut, e.gapsURL()+"/"+gap.ID, http.StatusOK, e.SignedIn, reqtest.JSON(gapBody(e.Doula.ID, &backup.ID)))

	e.requireNoNotice()
}

func TestNotice_ACoverNamedOnALiveGapIsMailed(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	gap := e.recordGap(e.SignedIn, gapBody(e.Doula.ID, nil))

	reqtest.ExpectStatus(t, http.MethodPut, e.gapsURL()+"/"+gap.ID, http.StatusOK, e.SignedIn, reqtest.JSON(gapBody(e.Doula.ID, &backup.ID)))

	e.requireNotice(e.drainNotices(), backup, putOnCallSubject)
}

func TestNotice_ACoverUndoneBeforeTheSendIsNotMailed(t *testing.T) {
	cases := map[string]func(*env, oncall.Gap){
		"the gap was cleared": func(e *env, gap oncall.Gap) {
			reqtest.ExpectStatus(e.T, http.MethodDelete, e.gapsURL()+"/"+gap.ID, http.StatusNoContent, e.SignedIn)
		},
		"the cover was taken away": func(e *env, gap oncall.Gap) {
			reqtest.ExpectStatus(e.T, http.MethodPut, e.gapsURL()+"/"+gap.ID, http.StatusOK, e.SignedIn, reqtest.JSON(gapBody(e.Doula.ID, nil)))
		},
		"the cover was taken off the birth": func(e *env, _ oncall.Gap) {
			e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = $2, ended_reason = 'taken_off' WHERE engagement_id = $1 AND staff_id <> $3`,
				e.Birth.ID, e.Staff.ID, e.Doula.ID)
		},
	}
	for name, undo := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			gap := e.coveredGap(e.backup())

			undo(e, gap)

			e.requireNoNotice()
		})
	}
}

func TestNotice_ChangedDaysMailThatDoula(t *testing.T) {
	e := newEnv(t)

	e.saveDays(oncall.DoulaDays{StaffID: e.Doula.ID, Stretches: []oncall.Stretch{oneDay(octFifteen)}})

	e.requireNotice(e.drainNotices(), e.Doula, onCallDaysSubject)
}

func TestNotice_DaysPutBackBeforeTheSendAreNotMailed(t *testing.T) {
	e := newEnv(t)

	e.saveDays(oncall.DoulaDays{StaffID: e.Doula.ID, Stretches: []oncall.Stretch{oneDay(octFifteen)}})
	e.saveDays(oncall.DoulaDays{StaffID: e.Doula.ID, Stretches: []oncall.Stretch{oneDay(octTwenty)}})
	e.saveDays(oncall.DoulaDays{StaffID: e.Doula.ID, Stretches: []oncall.Stretch{}})

	e.requireNoNotice()
}

// One press of "Add" on a gap is three writes: on the birth, the days, and the
// cover.
func TestNotice_TheThreeWritesOfOnePressSendOneMail(t *testing.T) {
	e := newEnv(t)
	added := fixture.Staff(t, e.DB, e.Practice, fixture.StaffName(backupName))
	tx := e.DB.BeginAdmin(t)
	if err := attachment.GrantOnCall(clock.Into(t.Context(), func() time.Time { return sceneNow }), tx, e.Practice.ID, e.Birth.ID, added.ID, e.Staff.ID); err != nil {
		t.Fatalf("grant: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	e.saveDays(oncall.DoulaDays{StaffID: added.ID, Stretches: []oncall.Stretch{oneDay(octTwelfth)}})
	e.coveredGap(added)

	e.requireNotice(e.drainNotices(), added, putOnCallSubject)
	if n := e.noticeRows(); n != 1 {
		t.Fatalf("on-call rows = %d, want 1", n)
	}
}

func TestNotice_OnePressOverTwoBirthsSendsTheCoverOneMail(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	camille := e.secondBirth(e.Doula)
	testdb.SeedGrantedAttachment(t, e.DB, camille.ID, backup.ID)

	e.record(e.SignedIn, "k-1", bulkBody(e.Doula.ID, birthOf(e.Birth.ID, &backup.ID), birthOf(camille.ID, &backup.ID)))

	sent := e.drainNotices()
	if len(sent) != 1 || sent[0].Subject != putOnCallSubject {
		t.Fatalf("sent %+v, want one mail to the cover", sent)
	}
}
