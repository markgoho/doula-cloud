package main

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/testdb"
)

const failuresPath = "/api/outbox-failures"

const (
	welcomeOutbox = "welcome_credits_outbox"
	siteOutbox    = "site_build_outbox"
	tokenOutbox   = "staff_token_mail_outbox"
)

type failureStack struct {
	*opsStack
	cookie string
}

func newFailureStack(t *testing.T) *failureStack {
	t.Helper()
	s := newOpsStack(t, false)
	return &failureStack{opsStack: s, cookie: s.signedInCookie()}
}

func (s *failureStack) failedWelcome(reason string, at time.Time) string {
	s.t.Helper()
	return testdb.Scalar[string](s.t, s.db.Admin, `
		INSERT INTO welcome_credits_outbox (practice_id, status, attempt_count, last_error, dead_letter_reason, dead_lettered_at, next_attempt_at, created_at)
		VALUES ($1, 'dead_lettered', 5, 'mailgun refused renata@example.com', $2, $3, $3, $3) RETURNING id::text`,
		testdb.SeedPractice(s.t, s.db, grantPracticeName), reason, at)
}

func (s *failureStack) failedTokenMail(at time.Time) string {
	s.t.Helper()
	return testdb.Scalar[string](s.t, s.db.Admin, `
		INSERT INTO staff_token_mail_outbox (identity_uid, kind, status, attempt_count, dead_letter_reason, dead_lettered_at)
		VALUES ('uid-token', 'password_reset', 'dead_lettered', 5, 'retries_exhausted', $1) RETURNING id::text`, at)
}

func (s *failureStack) get(path string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.send(http.MethodGet, path, s.cookie, nil, nil)
}

func (s *failureStack) list() opsapi.OutboxFailures {
	s.t.Helper()
	w := s.get(failuresPath)
	if w.Code != http.StatusOK {
		s.t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if body := w.Body.String(); strings.Contains(body, "renata") || strings.Contains(body, grantPracticeName) {
		s.t.Errorf("body %s names a person or a Practice", body)
	}
	var out opsapi.OutboxFailures
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		s.t.Fatalf("decode: %v", err)
	}
	return out
}

func rowPath(name, id string) string { return failuresPath + "/" + name + "/" + id }

func (s *failureStack) requeue(name, id, key string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(rowPath(name, id)+"/requeues", s.cookie, key, map[string]any{})
}

func TestOutboxFailures_ListsRowsThatRanOutOfRetriesWithTheOnesThatCanBeSentAgainFirst(t *testing.T) {
	s := newFailureStack(t)
	if got := s.list(); got.Total != 0 || got.Items == nil {
		t.Fatalf("failures = %+v, want an empty list", got)
	}
	token := s.failedTokenMail(s.now)
	older := s.failedWelcome("retries_exhausted", s.now.Add(-48*time.Hour))
	newer := s.failedWelcome("retries_exhausted", s.now.Add(-time.Hour))
	s.failedWelcome("own_data", s.now)

	got := s.list()

	if got.Total != 3 || len(got.Items) != 3 || got.Items[0].ID != newer || got.Items[1].ID != older || got.Items[2].ID != token {
		t.Fatalf("failures = %+v, want %s, %s then %s", got, newer, older, token)
	}
	first, last := got.Items[0], got.Items[2]
	if first.Outbox != welcomeOutbox || first.Attempts != 5 || first.FailedAt == nil || !first.FailedAt.Equal(s.now.Add(-time.Hour)) || first.BlockedBy != nil {
		t.Errorf("first = %+v, want the newest welcome mail, free to send again", first)
	}
	if last.BlockedBy == nil || *last.BlockedBy != opsapi.OutboxBlockTokenCleared {
		t.Errorf("last = %+v, want a cleared token", last)
	}
}

func TestOutboxRequeue_PutsTheRowBackOnceAndRecordsWho(t *testing.T) {
	s := newFailureStack(t)
	id := s.failedWelcome("retries_exhausted", s.now.Add(-time.Hour))
	if w := s.get(rowPath(welcomeOutbox, id)); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), id) {
		t.Fatalf("read = %d %s, want the row", w.Code, w.Body)
	}

	first := s.requeue(welcomeOutbox, id, "k-1")

	if first.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", first.Code, first.Body)
	}
	if n := s.count(`SELECT count(*) FROM welcome_credits_outbox WHERE id = $1 AND status = $2 AND attempt_count = 0
	                    AND next_attempt_at = $3 AND dead_letter_reason IS NULL AND dead_lettered_at IS NULL`,
		id, outbox.TransitionRequeue.To, s.now); n != 1 {
		t.Error("the row is not due now with every attempt ahead of it")
	}
	act := s.requireAct("outbox_row_requeued", wantAct{at: s.now})
	for _, want := range []string{welcomeOutbox, id, `"attempts": 5`, "failedAt"} {
		if !strings.Contains(act.Details, want) {
			t.Errorf("act details = %s, want %s", act.Details, want)
		}
	}

	requireReplay(t, first, s.requeue(welcomeOutbox, id, "k-1"))
	if w := s.requeue(welcomeOutbox, id, "k-2"); w.Code != http.StatusNotFound {
		t.Errorf("a second act = %d, want 404 for a row no longer failed", w.Code)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'outbox_row_requeued'`); n != 1 {
		t.Errorf("acts = %d, want 1", n)
	}
}

func TestOutboxRequeue_QueuesASiteBuildThoughItHasNoDueTime(t *testing.T) {
	s := newFailureStack(t)
	id := testdb.Scalar[string](t, s.db.Admin, `
		INSERT INTO site_build_outbox (practice_id, status, attempt_count, dead_letter_reason, dead_lettered_at)
		VALUES ($1, 'dead_lettered', 10, 'retries_exhausted', $2) RETURNING id::text`, testdb.SeedPractice(t, s.db, "Site"), s.now)

	if w := s.requeue(siteOutbox, id, "k-1"); w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if n := s.count(`SELECT count(*) FROM site_build_outbox WHERE id = $1 AND status = 'pending' AND attempt_count = 0`, id); n != 1 {
		t.Error("the site build is not pending")
	}
}

func TestOutboxRequeue_SaysWhyARowCannotBeSentAgain(t *testing.T) {
	s := newFailureStack(t)
	id := s.failedTokenMail(s.now)

	requireConflict(t, s.requeue(tokenOutbox, id, "k-1"), msgOutboxRowNoToken)

	if testdb.Scalar[bool](t, s.db.Ops, `SELECT ops_requeue_outbox_row($1, $2, now())`, tokenOutbox, id) {
		t.Error("the function queued a row whose token was cleared")
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'outbox_row_requeued'`); n != 0 {
		t.Errorf("acts = %d, want none for a refusal", n)
	}
}

func TestOutboxRequeue_LeavesARowWhoseEventAlreadyHasOneWaiting(t *testing.T) {
	s := newFailureStack(t)
	practice := testdb.SeedPractice(t, s.db, "Payouts")
	id := testdb.Scalar[string](t, s.db.Admin, `
		INSERT INTO low_credit_outbox (practice_id, status, attempt_count, dead_letter_reason, dead_lettered_at)
		VALUES ($1, 'dead_lettered', 5, 'retries_exhausted', $2) RETURNING id::text`, practice, s.now)
	s.exec(`INSERT INTO low_credit_outbox (practice_id) VALUES ($1)`, practice)

	requireConflict(t, s.requeue("low_credit_outbox", id, "k-1"), msgOutboxRowSuperseded)
}

func TestOutboxRequeue_FindsOnlyAFailedRowOfAnOutbox(t *testing.T) {
	s := newFailureStack(t)
	ownData := s.failedWelcome("own_data", s.now)
	for name, path := range map[string]string{
		"no such row":       rowPath(welcomeOutbox, "00000000-0000-4000-8000-000000000000"),
		"not an id":         rowPath(welcomeOutbox, "row-1"),
		"not an outbox":     rowPath("practices", ownData),
		"its own data":      rowPath(welcomeOutbox, ownData),
		"in another outbox": rowPath(siteOutbox, ownData),
	} {
		if w := s.get(path); w.Code != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404", name, w.Code)
		}
	}
	if w := s.requeue("practices", ownData, "k-1"); w.Code != http.StatusNotFound {
		t.Errorf("requeue outside an outbox = %d, want 404", w.Code)
	}
}

func TestOutboxRequeue_TakesNoFieldsAndNeedsAKey(t *testing.T) {
	s := newFailureStack(t)
	id := s.failedWelcome("retries_exhausted", s.now)

	if w := s.requeue(welcomeOutbox, id, ""); w.Code != http.StatusBadRequest {
		t.Errorf("no key = %d, want 400", w.Code)
	}
	if w := s.postKeyed(rowPath(welcomeOutbox, id)+"/requeues", s.cookie, "k-1", map[string]any{"by": "me"}); w.Code != http.StatusBadRequest {
		t.Errorf("a field = %d, want 400", w.Code)
	}
}

// Every outbox that ops lists a failed row from can take one back, or says
// why not: a new outbox whose table the function cannot move fails here.
func TestOutboxRequeue_EveryOutboxIsMovedOrBlocked(t *testing.T) {
	s := newFailureStack(t)
	rows, err := s.db.Admin.QueryContext(t.Context(), `
		SELECT c.relname,
		       EXISTS (SELECT 1 FROM pg_attribute t WHERE t.attrelid = c.oid AND t.attname IN ('token', 'invite_token', 'access_code') AND NOT t.attisdropped),
		       EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.conname = c.relname || '_secret_cleared')
		  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r'
		 WHERE a.attname = 'dead_lettered_at' AND NOT a.attisdropped`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	seen := 0
	for rows.Next() {
		var table string
		var holdsSecret, saysCleared bool
		if err := rows.Scan(&table, &holdsSecret, &saysCleared); err != nil {
			t.Fatal(err)
		}
		seen++
		if holdsSecret != saysCleared {
			t.Errorf("%s holds a secret = %v but its _secret_cleared CHECK exists = %v, so ops would offer to send a row with no link in it", table, holdsSecret, saysCleared)
		}
	}
	if err := rows.Err(); err != nil || seen == 0 {
		t.Fatalf("saw %d outboxes, err %v", seen, err)
	}
}
