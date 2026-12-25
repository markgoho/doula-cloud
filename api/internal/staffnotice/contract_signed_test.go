package staffnotice_test

import (
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

type signedContractFixture struct {
	fixture
	engagementID string
	contractID   string
}

// newSignedContractFixture is a signed Contract the contractor Doula on the
// Engagement sent.
func newSignedContractFixture(t *testing.T) signedContractFixture {
	t.Helper()
	f := newFixture(t)
	engagementID := f.attachedEngagement(t)
	s := signedContractFixture{fixture: f, engagementID: engagementID}
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, sent_by, signed_at)
		 VALUES ($1, 'signed', 'Terms', 75000, now(), $2, now()) RETURNING id`, engagementID, f.doulaID,
	).Scan(&s.contractID); err != nil {
		t.Fatalf("seed contract: %v", err)
	}
	return s
}

func (f signedContractFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("exec %q: %v", query, err)
	}
}

func (f signedContractFixture) queueSigned(t *testing.T) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := staffnotice.QueueContractSigned(t.Context(), tx, f.practiceID, f.contractID); err != nil {
		t.Fatalf("queue: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

// told is every Staff member with a notice of the Contract.
func (f signedContractFixture) told(t *testing.T) []string {
	t.Helper()
	var all string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT COALESCE(string_agg(recipient_staff_id::text, ',' ORDER BY recipient_staff_id), '')
		   FROM staff_notice_outbox WHERE kind = 'contract_signed' AND subject_id = $1`, f.contractID,
	).Scan(&all); err != nil {
		t.Fatalf("read notices: %v", err)
	}
	return strings.Split(all, ",")
}

func TestQueueContractSigned_TellsTheSenderOnce(t *testing.T) {
	f := newSignedContractFixture(t)

	f.queueSigned(t)
	f.queueSigned(t)

	if got := f.told(t); !slices.Equal(got, []string{f.doulaID}) {
		t.Fatalf("told %v, want the sender %s alone", got, f.doulaID)
	}
}

func TestQueueContractSigned_TellsEachOwnerAndAdminWhenTheSenderCannotOpenIt(t *testing.T) {
	for name, change := range map[string]string{
		"left the Practice":            `DELETE FROM practice_memberships WHERE staff_id = $1`,
		"a contractor taken off of it": `UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE staff_id = $1`,
		"nobody on record sent it":     `UPDATE contracts SET sent_by = NULL WHERE sent_by = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newSignedContractFixture(t)
			adminID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{"admin"}, "employee")
			f.exec(t, change, f.doulaID)

			f.queueSigned(t)

			want := []string{f.ownerID, adminID}
			slices.Sort(want)
			if got := f.told(t); !slices.Equal(got, want) {
				t.Fatalf("told %v, want the Owner and the Admin %v", got, want)
			}
		})
	}
}

func TestWorker_TellsTheSenderAContractWasSignedAndNamesNoOne(t *testing.T) {
	f := newSignedContractFixture(t)
	f.queueSigned(t)

	requireOneLinkMail(t, f.run(t, putOnNow), "A client signed a contract on DoulaCloud",
		appBaseURL+"/practices/"+f.practiceID+"/engagements/"+f.engagementID+"#contract-"+f.contractID)
}

func TestWorker_SaysNothingOfASignedContractThatIsVoidedOrOutOfReach(t *testing.T) {
	for name, change := range map[string]string{
		"no longer signed": `UPDATE contracts SET status = 'voided', voided_at = now() WHERE sent_by = $1`,
		"out of reach":     `UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE staff_id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newSignedContractFixture(t)
			f.queueSigned(t)
			f.exec(t, change, f.doulaID)

			requireMails(t, f.run(t, putOnNow), 0)
		})
	}
}
