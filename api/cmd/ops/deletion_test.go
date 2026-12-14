package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/testdb"
)

const deletionPracticeName = "Walk Leftover"

type deletionStack struct {
	*opsStack
	practiceID string
}

func newDeletionStack(t *testing.T, forTesting bool) *deletionStack {
	t.Helper()
	s := &deletionStack{opsStack: newOpsStack(t, false)}
	s.practiceID = testdb.SeedPractice(t, s.db, deletionPracticeName)
	if forTesting {
		s.exec(`UPDATE practices SET for_testing = true WHERE id = $1`, s.practiceID)
	}
	return s
}

func (s *deletionStack) path() string { return "/api/practices/" + s.practiceID + "/deletion" }

func (s *deletionStack) check(cookie string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.send(http.MethodGet, s.path(), cookie, nil, nil)
}

func (s *deletionStack) start(cookie string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(s.path(), cookie, "delete-1", map[string]any{})
}

func (s *deletionStack) standing() string {
	s.t.Helper()
	return testdb.Scalar[string](s.t, s.db.Admin, `SELECT standing::text FROM practices WHERE id = $1`, s.practiceID)
}

func (s *deletionStack) outbox() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM practice_deletion_outbox WHERE practice_id = $1 AND status = 'pending'`, s.practiceID)
}

func (s *deletionStack) acts() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM operator_acts WHERE action = 'practice_deletion_requested'`)
}

func TestDeletionCheck_StatesThePracticeItsMarkAndWhatWouldRefuseIt(t *testing.T) {
	s := newDeletionStack(t, true)

	w := s.check(s.signedInCookie())

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	want := `{"practiceName":"` + deletionPracticeName + `","forTesting":true,"pending":false,"hasUnsettledInvoices":false}`
	if got := strings.TrimSpace(w.Body.String()); got != want {
		t.Errorf("body = %s\nwant %s", got, want)
	}
}

func TestDeletion_AnUnknownOrDeletedPracticeIsNotFound(t *testing.T) {
	s := newDeletionStack(t, true)
	cookie := s.signedInCookie()
	gone := testdb.SeedPractice(t, s.db, "Gone")
	testdb.SeedPracticeDeletion(t, s.db, gone, listSignedUp, listGrantedAt, &listGrantedAt)

	for _, id := range []string{malformedPracticeID, unknownPracticeID, gone} {
		if w := s.send(http.MethodGet, "/api/practices/"+id+"/deletion", cookie, nil, nil); w.Code != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404", id, w.Code)
		}
		if w := s.postKeyed("/api/practices/"+id+"/deletion", cookie, "k", map[string]any{}); w.Code != http.StatusNotFound {
			t.Errorf("%s: start status = %d, want 404", id, w.Code)
		}
	}
}

func TestDeletion_StartsTheSameWindowAnOwnersDeletionOpens(t *testing.T) {
	s := newDeletionStack(t, true)

	w := s.start(s.signedInCookie())

	finalizeAt, reminderAt := practicedeletion.Schedule(s.now.UTC())
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if !strings.Contains(w.Body.String(), `"practiceName":"`+deletionPracticeName+`"`) || !strings.Contains(w.Body.String(), finalizeAt.Format(time.RFC3339)) {
		t.Errorf("body = %s, want the name and the finalize date %s", w.Body, finalizeAt)
	}
	if got := s.standing(); got != string(practicedeletion.StandingPendingDeletion) {
		t.Errorf("standing = %s, want pending_deletion", got)
	}
	var requestedAt, finalizesAt time.Time
	var byStaff *string
	var byAct string
	if err := s.db.Admin.QueryRowContext(t.Context(),
		`SELECT deletion_requested_at, deletion_finalize_at, deletion_requested_by::text, deletion_requested_by_operator_act_id::text
		   FROM practices WHERE id = $1`, s.practiceID).Scan(&requestedAt, &finalizesAt, &byStaff, &byAct); err != nil {
		t.Fatalf("read the Practice: %v", err)
	}
	if !requestedAt.Equal(s.now) || !finalizesAt.Equal(finalizeAt) || byStaff != nil {
		t.Errorf("requested %s finalizes %s by staff %v, want %s, %s and no Staff", requestedAt, finalizesAt, byStaff, s.now, finalizeAt)
	}
	act := s.requireAct("practice_deletion_requested", wantAct{subjectKind: subjectPractice, subjectID: s.practiceID, at: s.now})
	if act.ID != byAct {
		t.Errorf("the Practice names act %s, want %s", byAct, act.ID)
	}
	if n := s.count(`SELECT count(*) FROM practice_deletion_outbox WHERE practice_id = $1 AND status = 'pending' AND (
			(act = 'finalize' AND next_attempt_at = $2) OR (act = 'reminder' AND next_attempt_at = $3))`,
		s.practiceID, finalizeAt, reminderAt); n != 2 {
		t.Errorf("outbox rows due at the window's dates = %d, want 2", n)
	}
	if n := s.count(`SELECT count(*) FROM activity WHERE practice_id = $1 AND action = 'practice_deletion_requested'
			AND actor_kind = 'operator' AND actor_operator_act_id = $2`, s.practiceID, act.ID); n != 1 {
		t.Errorf("operator Activity rows = %d, want 1", n)
	}
}

func TestDeletion_ARetryUnderTheSameKeyIsTheSameDeletion(t *testing.T) {
	s := newDeletionStack(t, true)
	cookie := s.signedInCookie()
	first := s.start(cookie)

	second := s.start(cookie)

	if second.Code != http.StatusOK || second.Body.String() != first.Body.String() {
		t.Errorf("retry = %d %s, want 200 %s", second.Code, second.Body, first.Body)
	}
	if s.acts() != 1 || s.outbox() != 2 {
		t.Errorf("acts = %d, outbox rows = %d, want 1 and 2", s.acts(), s.outbox())
	}
}

func TestDeletion_RefusesWhatItMustNotDelete(t *testing.T) {
	for _, tc := range []struct {
		name  string
		setup func(s *deletionStack)
		want  string
	}{
		{"a Practice that is not for testing", func(s *deletionStack) {
			s.exec(`UPDATE practices SET for_testing = false WHERE id = $1`, s.practiceID)
		}, msgDeletionNotForTesting},
		{"a Practice already set to be deleted", func(s *deletionStack) {
			testdb.SeedPendingDeletion(t, s.db, s.practiceID)
		}, msgDeletionPending},
		{"a Practice with an unsettled Invoice", func(s *deletionStack) {
			testdb.SeedUnsettledInvoice(t, s.db, s.practiceID)
		}, msgDeletionUnsettled},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := newDeletionStack(t, true)
			tc.setup(s)
			before := s.standing()

			w := s.start(s.signedInCookie())

			if w.Code != http.StatusConflict {
				t.Fatalf("status = %d, want 409; body %s", w.Code, w.Body)
			}
			if got := decodeError(t, w).Message; got != tc.want {
				t.Errorf("message = %q, want %q", got, tc.want)
			}
			if s.standing() != before || s.acts() != 0 {
				t.Errorf("standing = %s (was %s), acts = %d, want no change and no act", s.standing(), before, s.acts())
			}
		})
	}
}

func TestDeletion_TheDatabaseRefusesAPracticeNotForTestingToo(t *testing.T) {
	s := newDeletionStack(t, false)

	started := testdb.Scalar[bool](t, s.db.Ops, `SELECT ops_start_practice_deletion($1, gen_random_uuid(), now(), now(), now())`, s.practiceID)

	if started || s.standing() != string(practicedeletion.StandingActive) || s.outbox() != 0 {
		t.Errorf("started = %v, standing = %s, outbox = %d, want a refusal and no change", started, s.standing(), s.outbox())
	}
}

func TestDeletion_RefusesAnyField(t *testing.T) {
	s := newDeletionStack(t, true)

	w := s.postKeyed(s.path(), s.signedInCookie(), "k", map[string]any{"who": "somebody"})

	if w.Code == http.StatusOK || s.standing() != string(practicedeletion.StandingActive) {
		t.Errorf("status = %d, standing = %s, want a refusal and no change", w.Code, s.standing())
	}
}

func TestDeletion_NeedsAnIdempotencyKey(t *testing.T) {
	s := newDeletionStack(t, true)

	w := s.send(http.MethodPost, s.path(), s.signedInCookie(), nil, map[string]any{})

	if w.Code != http.StatusBadRequest || s.standing() != string(practicedeletion.StandingActive) {
		t.Errorf("status = %d, standing = %s, want 400 and no change", w.Code, s.standing())
	}
}

func TestDeletionCheck_SaysWhenADeletionIsPending(t *testing.T) {
	s := newDeletionStack(t, true)
	cookie := s.signedInCookie()
	s.start(cookie)

	w := s.check(cookie)

	finalizeAt, _ := practicedeletion.Schedule(s.now.UTC())
	if !strings.Contains(w.Body.String(), `"pending":true`) || !strings.Contains(w.Body.String(), finalizeAt.Format(time.RFC3339)) {
		t.Errorf("body = %s, want pending with finalize date %s", w.Body, finalizeAt)
	}
}
