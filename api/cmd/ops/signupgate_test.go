package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/testdb"
)

const (
	signupGatePath     = "/api/signup-gate"
	signupGateOpenPath = "/api/signup-gate/openings"
)

// closedGateStack is an ops stack whose signup gate is closed, as the
// deployed database is until January; the testdb template opens it.
func closedGateStack(t *testing.T) *opsStack {
	t.Helper()
	s := newOpsStack(t, false)
	testdb.CloseSignupGate(t, s.db)
	return s
}

func (s *opsStack) openSignupGate(cookie, key string, body any) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(signupGateOpenPath, cookie, key, body)
}

func (s *opsStack) gateActs() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM operator_acts WHERE action = 'signup_gate_opened'`)
}

func (s *opsStack) gateIsOpen() bool {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM signup_gate WHERE opened_at IS NOT NULL`) == 1
}

func (s *opsStack) admits(address string) bool {
	s.t.Helper()
	var admitted bool
	if err := s.db.App.QueryRowContext(s.t.Context(), `SELECT signup_admits($1)`, address).Scan(&admitted); err != nil {
		s.t.Fatalf("ask signup_admits: %v", err)
	}
	return admitted
}

func TestSignupGateOpen_OpensTheGateForEveryoneAndRecordsWhoOpenedIt(t *testing.T) {
	s := closedGateStack(t)
	cookie := s.steppedUpCookie()
	steppedUp := s.now
	s.now = s.now.Add(time.Minute)
	if s.admits("anyone@example.com") {
		t.Fatal("a closed gate admits an address not on the allowlist")
	}

	w := s.openSignupGate(cookie, "gate-key-1", map[string]any{})

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	if want := `{"openedAt":"2026-11-02T09:01:00Z"}`; strings.TrimSpace(w.Body.String()) != want {
		t.Errorf("body = %s\nwant %s", w.Body, want)
	}
	act := s.requireAct("signup_gate_opened", wantAct{steppedUp: steppedUp, at: s.now, details: `{"requestKey": "gate-key-1"}`})
	if n := s.count(`SELECT count(*) FROM signup_gate WHERE operator_act_id = $1 AND opened_at = $2`, act.ID, s.now); n != 1 {
		t.Errorf("gate rows keyed to the act = %d, want 1", n)
	}
	if !s.admits("anyone@example.com") {
		t.Error("an open gate does not admit every address")
	}
	if s.stepUpAt(cookie) != nil {
		t.Error("the step-up is not spent")
	}
}

func TestSignupGateOpen_ARetryUnderTheSameKeyIsTheSameOpening(t *testing.T) {
	s := closedGateStack(t)
	first := s.openSignupGate(s.steppedUpCookie(), "gate-key-1", map[string]any{})
	s.now = s.now.Add(time.Minute)

	second := s.openSignupGate(s.steppedUpCookie(), "gate-key-1", map[string]any{})

	if second.Code != http.StatusOK || first.Body.String() != second.Body.String() {
		t.Errorf("second opening = %d %s, want the first opening's 200 %s", second.Code, second.Body, first.Body)
	}
	if s.gateActs() != 1 {
		t.Errorf("acts = %d, want 1", s.gateActs())
	}
}

func TestSignupGateOpen_RefusesAGateAlreadyOpen(t *testing.T) {
	s := closedGateStack(t)
	s.now = time.Date(2027, 1, 2, 1, 0, 0, 0, time.UTC)
	s.openSignupGate(s.steppedUpCookie(), "gate-key-1", map[string]any{})
	s.now = s.now.AddDate(0, 0, 3)

	w := s.openSignupGate(s.steppedUpCookie(), "gate-key-2", map[string]any{})

	if w.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body %s", w.Code, w.Body)
	}
	want := "The signup gate is already open. It was opened on January 1, 2027, and nothing has changed."
	if got := decodeError(t, w).Message; got != want {
		t.Errorf("message = %q\nwant %q", got, want)
	}
	if s.gateActs() != 1 {
		t.Errorf("acts = %d, want 1", s.gateActs())
	}
}

// The gate the testdb template opens has no act behind it, the shape a
// gate opened before ops had the act takes; it is refused all the same.
func TestSignupGateOpen_RefusesAGateOpenedWithNoActOnRecord(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.openSignupGate(s.steppedUpCookie(), "gate-key-1", map[string]any{})

	if w.Code != http.StatusConflict || !strings.HasPrefix(decodeError(t, w).Message, "The signup gate is already open.") {
		t.Fatalf("status = %d, body %s; want the already-open refusal", w.Code, w.Body)
	}
	if s.gateActs() != 0 {
		t.Errorf("acts = %d, want none", s.gateActs())
	}
}

func TestSignupGateOpen_RefusesAStaleOrMissingStepUp(t *testing.T) {
	s := closedGateStack(t)
	stale := s.steppedUpCookie()
	s.now = s.now.Add(stepUpLimit)

	for name, cookie := range map[string]string{"stale": stale, "missing": s.signedInCookie()} {
		w := s.openSignupGate(cookie, "gate-key-"+name, map[string]any{})
		if decodeError(t, w).Code != apierr.CodeSecondFactorRequired || w.Code != http.StatusForbidden {
			t.Errorf("%s step-up: status = %d, body %s; want 403 %s", name, w.Code, w.Body, apierr.CodeSecondFactorRequired)
		}
	}
	if s.gateIsOpen() || s.gateActs() != 0 {
		t.Errorf("open = %v, acts = %d, want closed with none", s.gateIsOpen(), s.gateActs())
	}
}

func TestSignupGateOpen_RefusesWithoutASession(t *testing.T) {
	s := closedGateStack(t)

	w := s.openSignupGate("", "gate-key-1", map[string]any{})

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
	if s.gateIsOpen() || s.gateActs() != 0 {
		t.Errorf("open = %v, acts = %d, want closed with none", s.gateIsOpen(), s.gateActs())
	}
}

func TestSignupGateOpen_TakesNoActorAndNoOtherField(t *testing.T) {
	s := closedGateStack(t)

	for _, field := range []string{"openedBy", "openerName"} {
		w := s.openSignupGate(s.steppedUpCookie(), "gate-key-"+field, map[string]any{field: anotherOperator})
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", field, w.Code)
			continue
		}
		if got := decodeError(t, w).Message; got != msgGateNoFields {
			t.Errorf("%s: message = %q, want %q", field, got, msgGateNoFields)
		}
	}
	if s.gateIsOpen() || s.gateActs() != 0 {
		t.Errorf("open = %v, acts = %d, want closed with none", s.gateIsOpen(), s.gateActs())
	}
}

func TestSignupGateOpen_NeedsAnIdempotencyKey(t *testing.T) {
	s := closedGateStack(t)

	w := s.openSignupGate(s.steppedUpCookie(), "", map[string]any{})

	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	if got := decodeError(t, w).Message; got != "Send an Idempotency-Key header with the opening." {
		t.Errorf("message = %q, want %q", got, "Send an Idempotency-Key header with the opening.")
	}
	if s.gateIsOpen() {
		t.Error("the gate opened")
	}
}

func TestSignupGateRead_SaysWhetherTheGateIsOpen(t *testing.T) {
	s := closedGateStack(t)
	cookie := s.signedInCookie()

	closed := s.send(http.MethodGet, signupGatePath, cookie, nil, nil)
	if closed.Code != http.StatusOK || strings.TrimSpace(closed.Body.String()) != `{"openedAt":null}` {
		t.Fatalf("closed = %d %s, want 200 {\"openedAt\":null}", closed.Code, closed.Body)
	}

	s.openSignupGate(s.steppedUpCookie(), "gate-key-1", map[string]any{})
	open := s.send(http.MethodGet, signupGatePath, cookie, nil, nil)
	if want := `{"openedAt":"2026-11-02T09:00:00Z"}`; open.Code != http.StatusOK || strings.TrimSpace(open.Body.String()) != want {
		t.Errorf("open = %d %s, want 200 %s", open.Code, open.Body, want)
	}
}

func TestSignupGateRead_RefusesWithoutASession(t *testing.T) {
	s := closedGateStack(t)

	if w := s.send(http.MethodGet, signupGatePath, "", nil, nil); w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
}
