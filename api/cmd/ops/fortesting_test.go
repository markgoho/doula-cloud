package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

const (
	forTestingPracticeName = "Bounce Loop Proof"
	fieldForTesting        = "forTesting"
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
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	gone := testdb.SeedPractice(t, s.db, "Gone")
	testdb.SeedPracticeDeletion(t, s.db, gone, listSignedUp, listGrantedAt, &listGrantedAt)

	for _, id := range []string{malformedPracticeID, unknownPracticeID, gone} {
		if w := s.send(http.MethodGet, "/api/practices/"+id+"/for-testing", cookie, nil, nil); w.Code != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404", id, w.Code)
		}
		if w := s.postKeyed("/api/practices/"+id+"/for-testing", cookie, "k", map[string]any{fieldForTesting: true}); w.Code != http.StatusNotFound {
			t.Errorf("%s: change status = %d, want 404", id, w.Code)
		}
	}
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
	s.requireAct("practice_marked_for_testing", wantAct{subjectKind: subjectPractice, subjectID: s.practiceID, at: s.now, details: `{"requestKey": "mark-1"}`})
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
	s.requireAct("practice_unmarked_for_testing", wantAct{subjectKind: subjectPractice, subjectID: s.practiceID, at: s.now, details: `{"requestKey": "unmark-1"}`})
	if n := s.rebuilds(); n != 2 {
		t.Errorf("rebuilds queued = %d, want 2", n)
	}
}

func TestForTesting_ARetryUnderTheSameKeyIsTheSameChange(t *testing.T) {
	s := newForTestingStack(t)
	cookie := s.signedInCookie()
	first := s.change(cookie, "mark-1", true)

	second := s.change(cookie, "mark-1", true)

	if second.Code != http.StatusOK || second.Body.String() != first.Body.String() {
		t.Errorf("retry = %d %s, want 200 %s", second.Code, second.Body, first.Body)
	}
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

			if w.Code != http.StatusConflict {
				t.Fatalf("status = %d, want 409; body %s", w.Code, w.Body)
			}
			if got := decodeError(t, w).Message; got != tc.want {
				t.Errorf("message = %q, want %q", got, tc.want)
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
