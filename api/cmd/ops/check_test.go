package main

import (
	"bytes"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/testdb"
)

const checkSecret = "check-secret"

type checkStack struct {
	*noticeStack
	stripe *billing.FakeStripeClient
}

func newCheckStack(t *testing.T) *checkStack {
	t.Helper()
	stripe := billing.NewFakeStripeClient()
	s := stackWith(t, Deps{Internal: internalauth.FromSecret(checkSecret), Stripe: stripemode.Same[billing.StripeClient](stripe)})
	return &checkStack{noticeStack: noticesOn(t, s), stripe: stripe}
}

func requireLines(t *testing.T, got string, wants ...string) {
	t.Helper()
	for _, want := range wants {
		if !strings.Contains(got, want) {
			t.Errorf("lines:\n%s\nwant %q", got, want)
		}
	}
}

// checkLines runs the check and returns the lines it logged.
func checkLines(t *testing.T, s *checkStack) string {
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

func (s *checkStack) deadLetter(practice, reason string, at time.Time) {
	s.t.Helper()
	s.exec(`INSERT INTO welcome_credits_outbox (practice_id, status, dead_letter_reason, dead_lettered_at, next_attempt_at, created_at) VALUES ($1, 'dead_lettered', $2, $3, $3, $3)`,
		testdb.SeedPractice(s.t, s.db, practice), reason, at)
}

func TestCheck_RefusesACallerThatIsNotScheduler(t *testing.T) {
	s := newCheckStack(t)

	if w := s.send(http.MethodPost, "/api/internal/check", s.signedInCookie(), nil, nil); w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401 for an operator's own session", w.Code)
	}
}

func TestCheck_WritesOneLineForEachFailingOutboxAndOneForTheRun(t *testing.T) {
	s := newCheckStack(t)
	s.deadLetter("One", "retries_exhausted", opsStart.Add(-time.Hour))
	s.deadLetter("Two", "retries_exhausted", opsStart.Add(-9*time.Hour))
	s.exec(`INSERT INTO site_build_outbox (practice_id, created_at) VALUES ($1, $2)`, testdb.SeedPractice(t, s.db, "Site"), opsStart.Add(-31*time.Minute))

	got := checkLines(t, s)

	requireLines(t, got,
		"signal=outbox_retries_exhausted outbox=welcome_credits_outbox rows=2\n",
		"signal=outbox_overdue outbox=site_build_outbox due_since=2026-11-02T08:29:00Z\n",
		"check: ran, 2 failing\n")
}

func TestCheck_WritesOnlyTheRunsLineWhenNothingIsFailing(t *testing.T) {
	s := newCheckStack(t)
	s.deadLetter("Own data", "own_data", opsStart.Add(-time.Hour))
	s.deadLetter("Old", "retries_exhausted", opsStart.Add(-13*time.Hour))
	s.exec(`INSERT INTO site_build_outbox (practice_id, created_at) VALUES ($1, $2)`, testdb.SeedPractice(t, s.db, "Site"), opsStart.Add(-29*time.Minute))

	if got := checkLines(t, s); strings.Contains(got, "signal=") || !strings.Contains(got, "check: ran, 0 failing") {
		t.Errorf("lines:\n%s\nwant the run's line alone", got)
	}
}

func TestCheck_CountsTheEventsStripeHasNotDeliveredAfterFifteenMinutes(t *testing.T) {
	s := newCheckStack(t)
	s.stripe.Undelivered = 2

	requireLines(t, checkLines(t, s), "signal=stripe_undelivered events=2\n", "check: ran, 1 failing\n")

	since, until := opsStart.AddDate(0, 0, -7), opsStart.Add(-15*time.Minute)
	if len(s.stripe.UndeliveredSince) != 1 || !s.stripe.UndeliveredSince[0].Equal(since) || !s.stripe.UndeliveredUntil[0].Equal(until) {
		t.Errorf("window = %v to %v, want %v to %v", s.stripe.UndeliveredSince, s.stripe.UndeliveredUntil, since, until)
	}
}

func TestCheck_StillReadsTheRestWhenStripeCannotBeRead(t *testing.T) {
	s := newCheckStack(t)
	s.stripe.UndeliveredEventsErr = errors.New("stripe down")
	s.deadLetter("One", "retries_exhausted", opsStart.Add(-time.Hour))

	got := checkLines(t, s)

	requireLines(t, got, "undelivered events could not be read: stripe down\n", "signal=outbox_retries_exhausted", "check: ran, 2 failing\n")
	if strings.Contains(got, "signal=stripe_undelivered") {
		t.Errorf("lines:\n%s\nwant no count of events nobody could read", got)
	}
}

func TestCheck_NamesARouteThatRefusedAnEventForItsMode(t *testing.T) {
	s := newCheckStack(t)
	for _, a := range []struct {
		route, outcome string
		at             time.Time
	}{
		{routeStripeConnect, "livemode_refused", opsStart.Add(-11 * time.Hour)},
		{routeStripePlatform, "livemode_refused", opsStart.Add(-13 * time.Hour)},
		{routeStripeAccount, "signature_refused", opsStart.Add(-time.Hour)},
	} {
		s.exec(`INSERT INTO webhook_arrivals (route, outcome, arrived_at) VALUES ($1, $2, $3)`, a.route, a.outcome, a.at)
	}

	requireLines(t, checkLines(t, s), "signal=stripe_livemode_refused route=stripe_connect refused=1\n", "check: ran, 1 failing\n")
}

func TestCheck_ReportsAnOwedStediNoticeUntilItIsRecordedAndNamesNobody(t *testing.T) {
	s := newCheckStack(t)
	id := s.withdraw(opsStart.Add(-time.Hour))

	got := checkLines(t, s)

	requireLines(t, got, "signal=stedi_notice_owed notices=1\n", "check: ran, 1 failing\n")
	if strings.Contains(got, grantPracticeName) || strings.Contains(got, s.practiceID) {
		t.Errorf("lines:\n%s\nwant no Practice named", got)
	}

	if w := s.record(id, "sent-1", s.owed().Items[0].Change); w.Code != http.StatusOK {
		t.Fatalf("record: status = %d; body %s", w.Code, w.Body)
	}
	requireLines(t, checkLines(t, s), "check: ran, 0 failing\n")
}

func TestCheck_LeavesOutANoticeFromAPracticeForTesting(t *testing.T) {
	s := newCheckStack(t)
	s.exec(`UPDATE practices SET for_testing = true WHERE id = $1`, s.practiceID)
	s.withdraw(opsStart.Add(-time.Hour))

	requireLines(t, checkLines(t, s), "check: ran, 0 failing\n")
}
