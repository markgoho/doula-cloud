package staffnotice_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

// dateSubjects are the two records a reminder can be about: a Membership with
// a Certification Statement date, and a Program enrollment with a
// revalidation date.
func dateSubjects(t *testing.T, f fixture) (membershipID, enrollmentID string) {
	t.Helper()
	membershipID = testdb.Scalar[string](t, f.db.Admin,
		`SELECT id::text FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, f.practiceID, f.doulaID)
	testdb.SignStatements(t, f.db, f.practiceID, f.doulaID, "2027-01-05")
	enrollmentID = testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status, revalidation_due)
		 VALUES ($1, $2, 'medicaid-ny', 'active', '2027-02-01') RETURNING id::text`, f.practiceID, membershipID)
	return membershipID, enrollmentID
}

func dateNotice(f fixture, recipientID, subjectID string) staffnotice.Notice {
	return staffnotice.Notice{PracticeID: f.practiceID, RecipientStaffID: recipientID, Kind: staffnotice.KindBillingDateDue, SubjectID: subjectID}
}

func TestWorker_MailsAContentFreeLinkToTheDoulasEnrollmentsPage(t *testing.T) {
	f := newFixture(t)
	membershipID, enrollmentID := dateSubjects(t, f)
	f.queue(t, dateNotice(f, f.ownerID, membershipID))
	f.queue(t, dateNotice(f, f.doulaID, enrollmentID))

	sent := requireMails(t, f.run(t, putOnNow), 2)

	link := appBaseURL + "/practices/" + f.practiceID + "/staff/" + f.doulaID + "/program-enrollments"
	for _, msg := range sent {
		if msg.Subject != "A date is coming due on DoulaCloud" || !strings.Contains(msg.Text, "\n"+link+"\n") {
			t.Fatalf("mail = %q / %q, want the subject and the link %q on its own line", msg.Subject, msg.Text, link)
		}
		requireContentFree(t, msg.Subject+msg.Text)
		for _, leaked := range []string{"2027", "Certification", "revalid", "medicaid"} {
			if strings.Contains(strings.ReplaceAll(msg.Text, link, ""), leaked) {
				t.Fatalf("mail names %q: %q", leaked, msg.Text)
			}
		}
	}
}

// mailsAfter queues a reminder about the Membership (statement) or the
// enrollment, runs change, and reports how many mails the worker sent.
func mailsAfter(t *testing.T, onMembership bool, change string) int {
	t.Helper()
	f := newFixture(t)
	membershipID, enrollmentID := dateSubjects(t, f)
	subject := enrollmentID
	if onMembership {
		subject = membershipID
	}
	f.queue(t, dateNotice(f, f.doulaID, subject))
	if _, err := f.db.Admin.ExecContext(t.Context(), change); err != nil {
		t.Fatalf("change: %v", err)
	}
	return len(f.run(t, putOnNow).Sent())
}

func TestWorker_MailsNothingOnceTheDateIsClearedOrTheEnrollmentEnded(t *testing.T) {
	cases := []struct {
		name         string
		onMembership bool
		change       string
	}{
		{"statement cleared", true, `DELETE FROM certification_statements`},
		{"revalidation cleared", false, `UPDATE program_enrollments SET revalidation_due = NULL`},
		{"enrollment ended", false, `UPDATE program_enrollments SET status = 'ended'`},
		{"enrollment gone", false, `DELETE FROM program_enrollments`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := mailsAfter(t, c.onMembership, c.change); got != 0 {
				t.Fatalf("mails = %d, want none", got)
			}
		})
	}
}

func TestWorker_LinksAGroupsStatementToClaimsInSettings(t *testing.T) {
	f := newFixture(t)
	if _, err := f.db.Admin.ExecContext(t.Context(), `UPDATE practices SET billing_npi = '1234567893' WHERE id = $1`, f.practiceID); err != nil {
		t.Fatal(err)
	}
	testdb.SignStatements(t, f.db, f.practiceID, "", "2027-01-05")
	f.queue(t, dateNotice(f, f.ownerID, f.practiceID))

	sent := requireMails(t, f.run(t, putOnNow), 1)

	if link := appBaseURL + "/practices/" + f.practiceID + "/settings/billing-setup"; !strings.Contains(sent[0].Text, "\n"+link+"\n") {
		t.Fatalf("mail = %q, want the link %q", sent[0].Text, link)
	}
}
