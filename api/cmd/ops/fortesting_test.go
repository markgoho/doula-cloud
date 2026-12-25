package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/testdb"
)

const (
	forTestingPracticeName = "Bounce Loop Proof"
	fieldForTesting        = "forTesting"
	creditsHeldField       = "creditsHeld"
)

type forTestingStack struct {
	*opsStack
	practiceID string
}

func newForTestingStack(t *testing.T) *forTestingStack {
	t.Helper()
	s := &forTestingStack{opsStack: newOpsStack(t, false)}
	s.practiceID = testdb.SeedPractice(t, s.db, forTestingPracticeName)
	return s
}

func (s *forTestingStack) check(cookie string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.send(http.MethodGet, "/api/practices/"+s.practiceID+"/for-testing", cookie, nil, nil)
}

func (s *forTestingStack) change(cookie, key string, forTesting bool) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed("/api/practices/"+s.practiceID+"/for-testing", cookie, key, map[string]any{fieldForTesting: forTesting})
}

func (s *forTestingStack) marked() bool {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM practices WHERE id = $1 AND for_testing`, s.practiceID) == 1
}

func (s *forTestingStack) rebuilds() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM site_build_outbox WHERE practice_id = $1 AND status = 'pending'`, s.practiceID)
}

func (s *forTestingStack) acts() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM operator_acts WHERE action IN ('practice_marked_for_testing', 'practice_unmarked_for_testing')`)
}

func TestForTestingCheck_StatesThePracticeAndItsMark(t *testing.T) {
	s := newForTestingStack(t)

	w := s.check(s.signedInCookie())

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	want := `{"practiceName":"` + forTestingPracticeName + `","forTesting":false}`
	if got := strings.TrimSpace(w.Body.String()); got != want {
		t.Errorf("body = %s\nwant %s", got, want)
	}
}

func TestForTestingCheck_AnUnknownOrDeletedPracticeIsNotFound(t *testing.T) {
	requireNotFound(t, newForTestingStack(t).opsStack, "/for-testing", map[string]any{fieldForTesting: true})
}

func TestForTesting_MarkingRecordsWhoAndWhenAndQueuesARebuild(t *testing.T) {
	s := newForTestingStack(t)

	w := s.change(s.signedInCookie(), "mark-1", true)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	want := `{"practiceName":"` + forTestingPracticeName + `","forTesting":true}`
	if got := strings.TrimSpace(w.Body.String()); got != want {
		t.Errorf("body = %s\nwant %s", got, want)
	}
	if !s.marked() {
		t.Error("the Practice is not marked for testing")
	}
	s.requireAct("practice_marked_for_testing", wantAct{subjectKind: string(opsapi.SubjectPractice), subjectID: s.practiceID, at: s.now, details: `{"requestKey": "mark-1"}`})
	if n := s.rebuilds(); n != 1 {
		t.Errorf("rebuilds queued = %d, want 1", n)
	}
}

func TestForTesting_UnmarkingRecordsItAndQueuesARebuild(t *testing.T) {
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	s.change(cookie, "mark-1", true)

	w := s.change(cookie, "unmark-1", false)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if s.marked() {
		t.Error("the Practice is still marked for testing")
	}
	s.requireAct("practice_unmarked_for_testing", wantAct{subjectKind: string(opsapi.SubjectPractice), subjectID: s.practiceID, at: s.now, details: `{"requestKey": "unmark-1"}`})
	if n := s.rebuilds(); n != 2 {
		t.Errorf("rebuilds queued = %d, want 2", n)
	}
}

func TestForTesting_ARetryUnderTheSameKeyIsTheSameChange(t *testing.T) {
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	first := s.change(cookie, "mark-1", true)

	second := s.change(cookie, "mark-1", true)

	requireReplay(t, first, second)
	if s.acts() != 1 || s.rebuilds() != 1 {
		t.Errorf("acts = %d, rebuilds = %d, want 1 and 1", s.acts(), s.rebuilds())
	}
}

func TestForTesting_RefusesAKeyAlreadyUsedTheOtherWay(t *testing.T) {
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	s.change(cookie, "mark-1", true)

	w := s.change(cookie, "mark-1", false)

	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422; body %s", w.Code, w.Body)
	}
	if !s.marked() || s.acts() != 1 {
		t.Errorf("marked = %v, acts = %d, want still marked and 1 act", s.marked(), s.acts())
	}
}

func TestForTesting_RefusesAChangeToTheMarkItAlreadyHas(t *testing.T) {
	for _, tc := range []struct {
		name       string
		forTesting bool
		want       string
	}{
		{"unmarking an unmarked Practice", false, msgAlreadyNotForTesting},
		{"marking a marked Practice", true, msgAlreadyForTesting},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := newForTestingStack(t)
			cookie := s.signedInCookie()
			if tc.forTesting {
				s.change(cookie, "first", true)
			}

			w := s.change(cookie, "second", tc.forTesting)

			requireConflict(t, w, tc.want)
		})
	}
}

// The mark picks the Stripe account a Practice is on (#4710), so once
// production is live it cannot move a Practice that already has records there.
func TestForTesting_OnceLiveRefusesAPracticeWithRecordsAtStripe(t *testing.T) {
	for _, tc := range []struct {
		name, column string
		mode         stripemode.Mode
		refused      bool
	}{
		{"live, a connected account", "stripe_connect_account_id", stripemode.Live, true},
		{"live, a Customer", "stripe_customer_id", stripemode.Live, true},
		{"live, nothing at Stripe", "", stripemode.Live, false},
		{"test mode, a Customer", "stripe_customer_id", stripemode.Test, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := &forTestingStack{opsStack: stackWith(t, Deps{StripeMode: tc.mode})}
			s.practiceID = testdb.SeedPractice(t, s.db, forTestingPracticeName)
			if tc.column != "" {
				testdb.Exec(t, s.db, `UPDATE practices SET `+tc.column+` = 'at_stripe' WHERE id = $1`, s.practiceID)
			}

			w := s.change(s.signedInCookie(), "mark-1", true)

			if !tc.refused {
				if w.Code != http.StatusOK || !s.marked() {
					t.Fatalf("status = %d, marked = %v, want it marked; body %s", w.Code, s.marked(), w.Body)
				}
				return
			}
			requireConflict(t, w, msgForTestingOnStripe)
			if s.marked() || s.acts() != 0 || s.rebuilds() != 0 {
				t.Errorf("marked = %v, acts = %d, rebuilds = %d, want nothing changed", s.marked(), s.acts(), s.rebuilds())
			}
		})
	}
}

func TestForTesting_RefusesAnyOtherField(t *testing.T) {
	s := newForTestingStack(t)

	w := s.postKeyed("/api/practices/"+s.practiceID+"/for-testing", s.signedInCookie(), "k",
		map[string]any{fieldForTesting: true, "who": "someone"})

	if w.Code == http.StatusOK || s.marked() {
		t.Errorf("status = %d, marked = %v, want a refusal and no change", w.Code, s.marked())
	}
}

func TestForTesting_NeedsAnIdempotencyKey(t *testing.T) {
	s := newForTestingStack(t)

	w := s.send(http.MethodPost, "/api/practices/"+s.practiceID+"/for-testing", s.signedInCookie(), nil, map[string]any{fieldForTesting: true})

	if w.Code != http.StatusBadRequest || s.marked() {
		t.Errorf("status = %d, marked = %v, want 400 and no change", w.Code, s.marked())
	}
}

func TestPracticeList_SaysWhichPracticesAreForTesting(t *testing.T) {
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	s.change(cookie, "mark-1", true)

	page := decodeList(t, s.list("/api/practices", cookie))

	if len(page.Items) != 1 || string(page.Items[0][fieldForTesting]) != jsonTrue {
		t.Errorf("items = %v, want the one Practice marked for testing", page.Items)
	}
}
