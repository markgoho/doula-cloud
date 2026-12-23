package main

import (
	"bytes"
	"log"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/testdb"
)

const checkSecret = "check-secret"

// checkLines runs the check and returns the lines it logged.
func checkLines(t *testing.T, s *opsStack) string {
	t.Helper()
	var out bytes.Buffer
	log.SetOutput(&out)
	defer log.SetOutput(os.Stderr)
	w := s.send(http.MethodPost, "/api/internal/check", "", http.Header{"X-Internal-Secret": {checkSecret}}, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	return out.String()
}

func (s *opsStack) deadLetter(practice, reason string, at time.Time) {
	s.t.Helper()
	s.exec(`INSERT INTO welcome_credits_outbox (practice_id, status, dead_letter_reason, dead_lettered_at, next_attempt_at, created_at) VALUES ($1, 'dead_lettered', $2, $3, $3, $3)`,
		testdb.SeedPractice(s.t, s.db, practice), reason, at)
}

func TestCheck_RefusesACallerThatIsNotScheduler(t *testing.T) {
	s := stackWith(t, Deps{Internal: internalauth.FromSecret(checkSecret)})

	if w := s.send(http.MethodPost, "/api/internal/check", s.signedInCookie(), nil, nil); w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401 for an operator's own session", w.Code)
	}
}

func TestCheck_WritesOneLineForEachFailingOutboxAndOneForTheRun(t *testing.T) {
	s := stackWith(t, Deps{Internal: internalauth.FromSecret(checkSecret)})
	s.deadLetter("One", "retries_exhausted", opsStart.Add(-time.Hour))
	s.deadLetter("Two", "retries_exhausted", opsStart.Add(-9*time.Hour))
	s.exec(`INSERT INTO site_build_outbox (practice_id, created_at) VALUES ($1, $2)`, testdb.SeedPractice(t, s.db, "Site"), opsStart.Add(-31*time.Minute))

	got := checkLines(t, s)

	for _, want := range []string{
		"signal=outbox_retries_exhausted outbox=welcome_credits_outbox rows=2\n",
		"signal=outbox_overdue outbox=site_build_outbox due_since=2026-11-02T08:29:00Z\n",
		"check: ran, 2 failing\n",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("lines:\n%s\nwant %q", got, want)
		}
	}
}

func TestCheck_WritesOnlyTheRunsLineWhenNothingIsFailing(t *testing.T) {
	s := stackWith(t, Deps{Internal: internalauth.FromSecret(checkSecret)})
	s.deadLetter("Own data", "own_data", opsStart.Add(-time.Hour))
	s.deadLetter("Old", "retries_exhausted", opsStart.Add(-13*time.Hour))
	s.exec(`INSERT INTO site_build_outbox (practice_id, created_at) VALUES ($1, $2)`, testdb.SeedPractice(t, s.db, "Site"), opsStart.Add(-29*time.Minute))

	if got := checkLines(t, s); strings.Contains(got, "signal=") || !strings.Contains(got, "check: ran, 0 failing") {
		t.Errorf("lines:\n%s\nwant the run's line alone", got)
	}
}
