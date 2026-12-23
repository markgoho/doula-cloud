package staffnotice_test

import (
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

type familyPickFixture struct {
	fixture
	engagementID string
	familyPickID string
	pickedOffer  string
}

func newFamilyPickFixture(t *testing.T) familyPickFixture {
	t.Helper()
	f := familyPickFixture{fixture: newFixture(t)}
	_, f.engagementID = testdb.SeedNamedEngagement(t, f.db, f.practiceID, adaezeFirstName+" "+adaezeFamilyName, "adaeze@example.com")
	f.familyPickID = testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO family_picks (engagement_id, family_decides_by, runs_out_at, opened_at, opened_by)
		 VALUES ($1, '2031-01-01', '2031-01-02', now(), $2) RETURNING id`, f.engagementID, f.ownerID)
	f.pickedOffer = testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO engagement_offers
		     (engagement_id, staff_id, employment_type, amount_cents, client_first_initial, client_area, due_date, offered_by, expires_at, family_pick_id, state, available_at)
		 VALUES ($1, $2, 'contractor', 45000, 'A', 'North side', '2030-04-01', $3, '2031-01-02', $4, 'available', now()) RETURNING id`,
		f.engagementID, f.doulaID, f.ownerID, f.familyPickID)
	f.exec(t, `UPDATE family_picks SET picked_offer_id = $1, picked_at = now() WHERE id = $2`, f.pickedOffer, f.familyPickID)
	return f
}

func (f familyPickFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("exec %s: %v", query, err)
	}
}

func (f familyPickFixture) queueNow(t *testing.T, actorStaffID string) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	for range 2 {
		if err := staffnotice.QueueFamilyPick(t.Context(), tx, f.practiceID, f.familyPickID, actorStaffID); err != nil {
			t.Fatalf("queue: %v", err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

func (f familyPickFixture) holdIsOver(t *testing.T) {
	t.Helper()
	f.exec(t, `UPDATE staff_notice_outbox SET next_attempt_at = now() - interval '1 minute'`)
}

func TestQueueFamilyPick_HoldsOneNoticeForEachOwnerAndAdminButTheActor(t *testing.T) {
	f := newFamilyPickFixture(t)
	adminID := testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{"admin"}, "employee")

	f.queueNow(t, f.ownerID)

	if got := testdb.Scalar[string](t, f.db.Admin, `SELECT string_agg(recipient_staff_id::text, ',') FROM staff_notice_outbox`); got != adminID {
		t.Fatalf("told %q, want the Admin %q once, and not the Owner who acted or the Doula", got, adminID)
	}
	if got := testdb.Scalar[float64](t, f.db.Admin, `SELECT extract(epoch FROM next_attempt_at - created_at)::float8 FROM staff_notice_outbox`); got != staffnotice.FamilyPickHold.Seconds() {
		t.Fatalf("held for %v seconds, want %v", got, staffnotice.FamilyPickHold)
	}
	requireMails(t, f.run(t, time.Now()), 0)
}

func TestWorker_TellsOfAFamilysPickAndNamesNoOne(t *testing.T) {
	for name, tc := range map[string]struct {
		change  string
		subject string
	}{
		"the pick stands": {"", "A client picked a doula on DoulaCloud"},
		"the Doula dropped out": {`UPDATE engagement_offers SET state = 'declined', decided_at = now(), decided_by = staff_id, decided_by_kind = 'staff' WHERE id = $1`,
			"The doula a client picked is not available on DoulaCloud"},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFamilyPickFixture(t)
			f.queueNow(t, "")
			if tc.change != "" {
				f.exec(t, tc.change, f.pickedOffer)
			}
			f.holdIsOver(t)

			sent := requireMails(t, f.run(t, time.Now()), 1)

			link := appBaseURL + "/practices/" + f.practiceID + "/engagements/" + f.engagementID + "#offers"
			if sent[0].To != "uid-owner@example.com" || sent[0].Subject != tc.subject || !strings.Contains(sent[0].Text, "\n"+link+"\n") {
				t.Fatalf("mail = %+v, want the Owner, %q and the link %q", sent[0], tc.subject, link)
			}
			requireContentFree(t, sent[0].Subject+sent[0].Text)
		})
	}
}

func TestWorker_SaysNothingOfAFamilysPickThatNeedsNobody(t *testing.T) {
	f := newFamilyPickFixture(t)
	f.queueNow(t, "")
	f.exec(t, `UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = current_date WHERE id = $1`, f.engagementID)
	f.holdIsOver(t)

	requireMails(t, f.run(t, time.Now()), 0)

	if got := testdb.Scalar[string](t, f.db.Admin, `SELECT status::text FROM staff_notice_outbox`); got != statusSkipped {
		t.Fatalf("status = %q, want skipped", got)
	}
}
