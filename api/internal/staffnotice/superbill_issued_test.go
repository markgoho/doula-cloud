package staffnotice_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

const roleDoula = "doula"

type superbillFixture struct {
	fixture
	employeeID   string
	engagementID string
	superbillID  string
}

func newSuperbillFixture(t *testing.T) superbillFixture {
	t.Helper()
	f := newFixture(t)
	employeeID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, employeeUID, []string{roleDoula}, "employee")
	_, engagementID := testdb.SeedNamedEngagement(t, f.db, f.practiceID, adaezeFirstName+" "+adaezeFamilyName, "adaeze@example.com")
	testdb.SeedGrantedAttachment(t, f.db, engagementID, f.doulaID)
	superbillID := testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO superbills (practice_id, engagement_id, status, reference, issued_at, issued_by)
		 VALUES ($1, $2, 'issued', 'SB-0001', now(), $3) RETURNING id`, f.practiceID, engagementID, f.ownerID)
	return superbillFixture{fixture: f, employeeID: employeeID, engagementID: engagementID, superbillID: superbillID}
}

func (f superbillFixture) notice(recipientID string) staffnotice.Notice {
	return staffnotice.Notice{
		PracticeID:       f.practiceID,
		RecipientStaffID: recipientID,
		Kind:             staffnotice.KindSuperbillIssued,
		SubjectID:        f.superbillID,
		TriggeredBy:      f.ownerID,
	}
}

func requireContentFree(t *testing.T, mailText string) {
	t.Helper()
	for _, named := range []string{adaezeFirstName, adaezeFamilyName, practiceNamed, ownerNamed} {
		if strings.Contains(mailText, named) {
			t.Fatalf("mail names %q: %q", named, mailText)
		}
	}
}

func TestWorker_MailsAnEmployedAndAContractorDoulaTheSuperbillNamingThem(t *testing.T) {
	f := newSuperbillFixture(t)
	f.queue(t, f.notice(f.employeeID))
	f.queue(t, f.notice(f.doulaID))

	sent := requireMails(t, f.run(t, putOnNow), 2)

	got := map[string]bool{}
	for _, msg := range sent {
		got[msg.To] = true
		if msg.Subject != "A superbill naming you was issued on DoulaCloud" {
			t.Fatalf("subject = %q", msg.Subject)
		}
		link := appBaseURL + "/practices/" + f.practiceID + "/engagements/" + f.engagementID
		if !strings.Contains(msg.Text, "\n"+link+"\n") {
			t.Fatalf("text = %q, want the link %q on its own line", msg.Text, link)
		}
		requireContentFree(t, msg.Subject+msg.Text)
	}
	if !got[employeeUID+"@example.com"] || !got[doulaAddress] {
		t.Fatalf("sent to %v, want the employee and the contractor", got)
	}
}

func TestWorker_MailsAContractorNothingOnceSheIsOffTheEngagement(t *testing.T) {
	f := newSuperbillFixture(t)
	f.queue(t, f.notice(f.doulaID))
	if _, err := f.db.Admin.ExecContext(t.Context(),
		`UPDATE engagement_attachments SET ended_at = now(), ended_by = $2, ended_reason = 'taken_off' WHERE engagement_id = $1`,
		f.engagementID, f.ownerID); err != nil {
		t.Fatalf("end attachment: %v", err)
	}

	requireMails(t, f.run(t, putOnNow), 0)
}

func TestWorker_MailsNothingOnceTheSuperbillIsVoidedOrGone(t *testing.T) {
	cases := map[string]string{
		"voided Superbill":  `UPDATE superbills SET status = 'voided', voided_at = now(), voided_by = $2 WHERE id = $1`,
		"deleted Superbill": `DELETE FROM superbills WHERE id = $1 AND $2::uuid IS NOT NULL`,
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := newSuperbillFixture(t)
			f.queue(t, f.notice(f.employeeID))
			if _, err := f.db.Admin.ExecContext(t.Context(), change, f.superbillID, f.ownerID); err != nil {
				t.Fatalf("change: %v", err)
			}

			requireMails(t, f.run(t, putOnNow), 0)
			var status string
			if err := f.db.Admin.QueryRowContext(t.Context(),
				`SELECT status::text FROM staff_notice_outbox WHERE subject_id = $1`, f.superbillID).Scan(&status); err != nil {
				t.Fatalf("read outbox: %v", err)
			}
			if status != statusSkipped {
				t.Fatalf("status = %s, want skipped", status)
			}
		})
	}
}
