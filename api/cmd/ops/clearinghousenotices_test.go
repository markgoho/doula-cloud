package main

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const noticesPath = "/api/clearinghouse-notices"

type noticeStack struct {
	*opsStack
	practiceID, staffID string
	cookie              string
}

func newNoticeStack(t *testing.T) *noticeStack {
	t.Helper()
	return noticesOn(t, newOpsStack(t, false))
}

// noticesOn gives a stack one Practice registered with Stedi.
func noticesOn(t *testing.T, on *opsStack) *noticeStack {
	t.Helper()
	s := &noticeStack{opsStack: on}
	s.practiceID = testdb.SeedPractice(t, s.db, grantPracticeName)
	s.staffID = testdb.SeedStaff(t, s.db, "notice-owner")
	s.cookie = s.signedInCookie()
	s.exec(`INSERT INTO clearinghouse_providers (practice_id, provider_id, registered_at) VALUES ($1, 'prv-1', $2)`,
		s.practiceID, s.now.Add(-30*24*time.Hour))
	return s
}

func (s *noticeStack) withdraw(at time.Time) string {
	s.t.Helper()
	return testdb.Scalar[string](s.t, s.db.Admin,
		`INSERT INTO clearinghouse_consent_withdrawals (practice_id, withdrawn_by, withdrawn_at) VALUES ($1, $2, $3) RETURNING id::text`,
		s.practiceID, s.staffID, at)
}

func (s *noticeStack) giveAgain(at time.Time) {
	s.t.Helper()
	s.exec(`UPDATE clearinghouse_consent_withdrawals SET given_again_by = $2, given_again_at = $3 WHERE practice_id = $1 AND given_again_at IS NULL`,
		s.practiceID, s.staffID, at)
}

func (s *noticeStack) enroll(id, payerID, transactionType, status string) {
	s.t.Helper()
	s.exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, enrollment_id)
	        VALUES ($1, $2, $3, $4, now(), now(), NULLIF($5, ''))`, s.practiceID, payerID, transactionType, status, id)
}

func (s *noticeStack) owed() opsapi.ClearinghouseNotices {
	s.t.Helper()
	w := s.send(http.MethodGet, noticesPath, s.cookie, nil, nil)
	if w.Code != http.StatusOK {
		s.t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	var out opsapi.ClearinghouseNotices
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		s.t.Fatalf("decode: %v", err)
	}
	return out
}

func (s *noticeStack) record(id, key string, change opsapi.ConsentChange) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(noticesPath+"/"+id+"/sent", s.cookie, key, map[string]any{"change": change})
}

func (s *noticeStack) unsettled() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM clearinghouse_consent_withdrawals
	                 WHERE clearinghouse_told_at IS NULL OR (given_again_at IS NOT NULL AND given_again_told_at IS NULL)`)
}

func TestClearinghouseNotices_AWithdrawalAsksToCancelOnlyWhatIsNotWithThePayer(t *testing.T) {
	s := newNoticeStack(t)
	s.exec(`UPDATE practices SET billing_name = 'Rooted Birth LLC', billing_npi = '1234567893' WHERE id = $1`, s.practiceID)
	s.enroll("enr-live", "medicaid-ny", "claims", "live")
	s.enroll("enr-waiting", "medicaid-ny", "remittance", "provider_action_required")
	s.enroll("enr-provisioning", "payer-off-the-list", "claims", "provisioning")
	s.enroll("enr-stedi", "payer-off-the-list", "remittance", "clearinghouse_action_required")
	id := s.withdraw(s.now)

	got := s.owed()

	if got.Total != 1 || len(got.Items) != 1 {
		t.Fatalf("notices = %+v, want 1", got)
	}
	n := got.Items[0]
	if n.ID != id || n.PracticeName != grantPracticeName || n.ForTesting || n.Change != opsapi.ConsentWithdrawn || !n.ChangedAt.Equal(s.now) {
		t.Errorf("notice = %+v", n)
	}
	if n.To != clearinghouseNoticeTo || n.CopyTo != clearinghouseNoticeCopyTo || !strings.Contains(n.Subject, "withdrew consent: Rooted Birth LLC") {
		t.Errorf("envelope = %s, %s, %s", n.To, n.CopyTo, n.Subject)
	}
	if want := "Provider: Rooted Birth LLC\nNPI: 1234567893\nStedi provider ID: prv-1\nConsent withdrawn: " + businessDay(s.now); !strings.Contains(n.Body, want) {
		t.Errorf("body = %s\nwant %s", n.Body, want)
	}
	_, lists, _ := strings.Cut(n.Body, "Please cancel these enrollment requests:")
	cancel, keep, found := strings.Cut(lists, "Please leave these enrollments as they are:")
	if !found || !strings.Contains(cancel, "enr-waiting") || !strings.Contains(cancel, "enr-stedi (payer-off-the-list, remittance)") ||
		!strings.Contains(keep, "enr-live") || !strings.Contains(keep, "enr-provisioning") || strings.Contains(keep, "enr-waiting") || strings.Contains(cancel, "enr-live") {
		t.Errorf("body = %s\nwant the waiting ones canceled and the live and provisioning ones kept", n.Body)
	}
}

func TestClearinghouseNotices_LeavesOutWhatThePracticeHasNot(t *testing.T) {
	s := newNoticeStack(t)
	s.enroll("enr-over", "medicaid-ny", "claims", "rejected")
	s.enroll("", "medicaid-ny", "remittance", "draft")
	s.withdraw(s.now)

	body := s.owed().Items[0].Body

	if !strings.Contains(body, "Provider: "+grantPracticeName+"\nStedi provider ID: prv-1\nConsent withdrawn:") {
		t.Errorf("body = %s, want the Practice's own name and no empty line", body)
	}
	for _, absent := range []string{"NPI", "enr-over", "Please cancel", "Please leave"} {
		if strings.Contains(body, absent) {
			t.Errorf("body = %s, want no %q", body, absent)
		}
	}
}

func TestClearinghouseNoticeSent_RecordsWhoAndWhenAndSettlesIt(t *testing.T) {
	s := newNoticeStack(t)
	id := s.withdraw(s.now.Add(-time.Hour))

	first := s.record(id, "k-1", opsapi.ConsentWithdrawn)

	if first.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", first.Code, first.Body)
	}
	act := s.requireAct("clearinghouse_notice_sent", wantAct{subjectKind: string(opsapi.SubjectPractice), subjectID: s.practiceID, at: s.now})
	if n := s.count(`SELECT count(*) FROM clearinghouse_consent_withdrawals
	                  WHERE id = $1 AND clearinghouse_told_at = $2 AND told_act_id = $3 AND given_again_told_at IS NULL`, id, s.now, act.ID); n != 1 {
		t.Error("the withdrawal does not name the act and the time")
	}
	if n := s.count(`SELECT count(*) FROM activity WHERE practice_id = $1 AND action = $2 AND actor_kind = 'operator' AND actor_operator_act_id = $3`,
		s.practiceID, activity.ActionConsentWithdrawalSent, act.ID); n != 1 {
		t.Errorf("Activity rows = %d, want 1", n)
	}
	if got := s.owed(); got.Total != 0 || len(got.Items) != 0 {
		t.Errorf("notices = %+v, want none", got)
	}

	requireReplay(t, first, s.record(id, "k-1", opsapi.ConsentWithdrawn))
	requireConflict(t, s.record(id, "k-2", opsapi.ConsentWithdrawn), msgNoticeNotOwed)
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'clearinghouse_notice_sent'`); n != 1 {
		t.Errorf("acts = %d, want 1", n)
	}
}

func TestClearinghouseNotices_ConsentGivenAgainIsOwedANoticeOfItsOwn(t *testing.T) {
	s := newNoticeStack(t)
	s.enroll("enr-waiting", "medicaid-ny", "claims", "provider_action_required")
	id := s.withdraw(s.now.Add(-48 * time.Hour))
	if w := s.record(id, "k-1", opsapi.ConsentWithdrawn); w.Code != http.StatusOK {
		t.Fatalf("status = %d; body %s", w.Code, w.Body)
	}
	s.giveAgain(s.now)

	n := s.owed().Items[0]

	if n.Change != opsapi.ConsentGivenAgain || !n.ChangedAt.Equal(s.now) || !strings.Contains(n.Subject, "gave consent again") ||
		!strings.Contains(n.Body, "Consent given again: "+businessDay(s.now)) || strings.Contains(n.Body, "cancel") {
		t.Errorf("notice = %+v, want the consent given again and nothing to cancel", n)
	}
	if w := s.record(id, "k-2", opsapi.ConsentGivenAgain); w.Code != http.StatusOK {
		t.Fatalf("status = %d; body %s", w.Code, w.Body)
	}
	if s.unsettled() != 0 {
		t.Error("the consent given again is still owed")
	}
	if n := s.count(`SELECT count(*) FROM activity WHERE practice_id = $1 AND action = $2`, s.practiceID, activity.ActionConsentReturnSent); n != 1 {
		t.Errorf("Activity rows = %d, want 1", n)
	}
	if n := s.count(`SELECT count(*) FROM clearinghouse_consent_withdrawals WHERE told_act_id <> given_again_told_act_id`); n != 1 {
		t.Error("the second notice overwrote who sent the first")
	}
}

func TestClearinghouseNotices_OnlyTheLatestChangeIsOwedAndSettlesTheEarlierOnes(t *testing.T) {
	s := newNoticeStack(t)
	s.withdraw(s.now.Add(-3 * time.Hour))
	s.giveAgain(s.now.Add(-2 * time.Hour))
	latest := s.withdraw(s.now.Add(-time.Hour))

	got := s.owed()

	if got.Total != 1 || got.Items[0].ID != latest || got.Items[0].Change != opsapi.ConsentWithdrawn {
		t.Fatalf("notices = %+v, want only the latest withdrawal", got)
	}
	if w := s.record(latest, "k-1", opsapi.ConsentWithdrawn); w.Code != http.StatusOK {
		t.Fatalf("status = %d; body %s", w.Code, w.Body)
	}
	if s.unsettled() != 0 {
		t.Error("an earlier change is still owed")
	}
}

func TestClearinghouseNotices_NothingIsOwedForAPracticeStediDidNotKnow(t *testing.T) {
	s := newNoticeStack(t)
	s.exec(`DELETE FROM clearinghouse_providers`)
	id := s.withdraw(s.now.Add(-2 * time.Hour))

	if got := s.owed(); got.Total != 0 {
		t.Errorf("notices = %+v, want none before Stedi has the provider", got)
	}
	requireConflict(t, s.record(id, "k-1", opsapi.ConsentWithdrawn), msgNoticeNotOwed)

	s.giveAgain(s.now.Add(-time.Hour))
	s.exec(`INSERT INTO clearinghouse_providers (practice_id, provider_id, registered_at) VALUES ($1, 'prv-1', $2)`, s.practiceID, s.now)
	if got := s.owed(); got.Total != 0 {
		t.Errorf("notices = %+v, want none for a withdrawal that ended before Stedi had the provider", got)
	}

	s.withdraw(s.now)
	if got := s.owed(); got.Total != 1 {
		t.Errorf("notices = %+v, want 1 once Stedi has the provider", got)
	}
}

func TestClearinghouseNoticeSent_RefusesAConsentThatChangedSinceItWasRead(t *testing.T) {
	s := newNoticeStack(t)
	id := s.withdraw(s.now.Add(-time.Hour))
	s.giveAgain(s.now)

	requireConflict(t, s.record(id, "k-1", opsapi.ConsentWithdrawn), msgNoticeNotOwed)

	recorded := testdb.Scalar[bool](t, s.db.Ops, `SELECT ops_record_clearinghouse_notice($1, 'withdrawn', gen_random_uuid(), now())`, id)
	if recorded || s.unsettled() != 1 {
		t.Errorf("recorded = %v, unsettled = %d, want the database to refuse it too", recorded, s.unsettled())
	}
}

func TestClearinghouseNoticeSent_RefusesWhatItCannotRead(t *testing.T) {
	s := newNoticeStack(t)
	id := s.withdraw(s.now)

	if w := s.record("not-an-id", "k", opsapi.ConsentWithdrawn); w.Code != http.StatusNotFound {
		t.Errorf("malformed id = %d, want 404", w.Code)
	}
	if w := s.record(id, "", opsapi.ConsentWithdrawn); w.Code != http.StatusBadRequest {
		t.Errorf("no key = %d, want 400", w.Code)
	}
	if w := s.postKeyed(noticesPath+"/"+id+"/sent", s.cookie, "k", map[string]any{"change": "withdrawn", "sentBy": "somebody"}); w.Code == http.StatusOK {
		t.Error("a field naming who sent it was accepted")
	}
	if s.unsettled() != 1 {
		t.Error("a refused act settled the notice")
	}
}
