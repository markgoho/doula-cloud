package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const (
	signupAddress   = "ana@example.com"
	signupPath      = "/api/signup-allowlist"
	fieldAddress    = "address"
	anotherOperator = "Someone Else"
)

func signupBody(address any) map[string]any {
	return map[string]any{fieldAddress: address}
}

func (s *opsStack) addSignupAddress(cookie, key string, body any) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(signupPath, cookie, key, body)
}

func (s *opsStack) signupRows() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM signup_allowlist`)
}

func (s *opsStack) signupActs() int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM operator_acts WHERE action = 'signup_address_added'`)
}

func TestSignupAddressAdd_AddsTheAddressAndRecordsWhoAddedIt(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.now = s.now.Add(time.Minute)

	w := s.addSignupAddress(cookie, "signup-key-1", signupBody("  Ana@Example.com "))

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	want := `{"address":"ana@example.com","forTesting":false,"addedAt":"2026-11-02T09:01:00Z"}`
	if got := strings.TrimSpace(w.Body.String()); got != want {
		t.Errorf("body = %s\nwant %s", got, want)
	}

	act := s.requireAct("signup_address_added", wantAct{at: s.now, details: `{"address": "ana@example.com", "forTesting": false, "requestKey": "signup-key-1"}`})
	if n := s.count(`SELECT count(*) FROM signup_allowlist WHERE address = $1 AND operator_act_id = $2 AND added_at = $3 AND NOT for_testing`,
		signupAddress, act.ID, s.now); n != 1 {
		t.Errorf("allowlist rows keyed to the act = %d, want 1", n)
	}
}

func TestSignupAddressAdd_AnAddressAddedForTestingIsMarkedSo(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	w := s.addSignupAddress(cookie, "signup-key-1", map[string]any{fieldAddress: signupAddress, fieldForTesting: true})

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	s.requireAct("signup_address_added", wantAct{at: s.now, details: `{"address": "ana@example.com", "forTesting": true, "requestKey": "signup-key-1"}`})
	if n := s.count(`SELECT count(*) FROM signup_allowlist WHERE address = $1 AND for_testing`, signupAddress); n != 1 {
		t.Errorf("allowlist rows for testing = %d, want 1", n)
	}
}

func TestSignupAddressAdd_RefusesAKeyAlreadyUsedForTheSameAddressTheOtherWay(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.addSignupAddress(cookie, "signup-key-1", signupBody(signupAddress))

	w := s.addSignupAddress(cookie, "signup-key-1", map[string]any{fieldAddress: signupAddress, fieldForTesting: true})

	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422; body %s", w.Code, w.Body)
	}
	if s.count(`SELECT count(*) FROM signup_allowlist WHERE for_testing`) != 0 {
		t.Error("the retry marked the address for testing")
	}
}

func TestSignupAddressAdd_ARetryUnderTheSameKeyIsTheSameAdd(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	first := s.addSignupAddress(cookie, "signup-key-1", signupBody(signupAddress))
	s.now = s.now.Add(time.Minute)
	second := s.addSignupAddress(cookie, "signup-key-1", signupBody("ANA@example.com"))

	if second.Code != http.StatusOK || second.Body.String() != first.Body.String() {
		t.Errorf("retry = %d %s, want 200 %s", second.Code, second.Body, first.Body)
	}
	if s.signupActs() != 1 || s.signupRows() != 1 {
		t.Errorf("acts = %d, rows = %d, want 1 and 1", s.signupActs(), s.signupRows())
	}
}

func TestSignupAddressAdd_RefusesAKeyAlreadyUsedForAnotherAddress(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.addSignupAddress(cookie, "signup-key-1", signupBody(signupAddress))

	w := s.addSignupAddress(cookie, "signup-key-1", signupBody("bea@example.com"))

	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422; body %s", w.Code, w.Body)
	}
	if got := decodeError(t, w).Message; got != msgSignupKeyReused {
		t.Errorf("message = %q, want %q", got, msgSignupKeyReused)
	}
	if s.signupActs() != 1 || s.signupRows() != 1 {
		t.Errorf("acts = %d, rows = %d, want 1 and 1", s.signupActs(), s.signupRows())
	}
}

func TestSignupAddressAdd_RefusesAnAddressAlreadyOnTheList(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	s.addSignupAddress(cookie, "signup-key-1", signupBody(signupAddress))
	s.now = s.now.AddDate(0, 0, 3)

	w := s.addSignupAddress(s.signedInCookie(), "signup-key-2", signupBody("Ana@Example.com"))

	if w.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body %s", w.Code, w.Body)
	}
	want := "ana@example.com is already on the signup allowlist. It was added on November 2, 2026, and nothing has changed."
	if got := decodeError(t, w).Message; got != want {
		t.Errorf("message = %q\nwant %q", got, want)
	}
	if s.signupActs() != 1 || s.signupRows() != 1 {
		t.Errorf("acts = %d, rows = %d, want 1 and 1", s.signupActs(), s.signupRows())
	}
}

// An address added at 01:00 UTC on 3 November is still 2 November in
// New York, which is the date the refusal says.
func TestSignupAddressAdd_TheRefusalDatesTheAddInNewYork(t *testing.T) {
	s := newOpsStack(t, false)
	s.now = time.Date(2026, 11, 3, 1, 0, 0, 0, time.UTC)
	cookie := s.signedInCookie()
	s.addSignupAddress(cookie, "signup-key-1", signupBody(signupAddress))

	w := s.addSignupAddress(cookie, "signup-key-2", signupBody(signupAddress))

	if got := decodeError(t, w).Message; !strings.Contains(got, "added on November 2, 2026") {
		t.Errorf("message = %q, want the New York date", got)
	}
}

func TestSignupAddressAdd_RefusesAnAddressThatIsNotOne(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	for name, address := range map[string]string{
		"empty":            "  ",
		"no at sign":       "ana.example.com",
		"nothing after at": "ana@",
	} {
		w := s.addSignupAddress(cookie, "signup-key-"+name, signupBody(address))
		if w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s: status = %d, want 422", name, w.Code)
			continue
		}
		e := decodeError(t, w)
		if e.Details[fieldAddress] != msgSignupAddressFormat {
			t.Errorf("%s: details = %v, want address: %q", name, e.Details, msgSignupAddressFormat)
		}
	}
	if s.signupActs() != 0 || s.signupRows() != 0 {
		t.Errorf("acts = %d, rows = %d, want none", s.signupActs(), s.signupRows())
	}
}

func TestSignupAddressAdd_TakesNoActorAndNoOtherField(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()

	for name, body := range map[string]any{
		"addedBy":  map[string]any{fieldAddress: signupAddress, "addedBy": anotherOperator},
		"actor":    map[string]any{fieldAddress: signupAddress, "actor": anotherOperator},
		"not text": signupBody(7),
	} {
		w := s.addSignupAddress(cookie, "signup-key-"+name, body)
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, w.Code)
			continue
		}
		if got := decodeError(t, w).Message; got != msgSignupOtherField {
			t.Errorf("%s: message = %q, want %q", name, got, msgSignupOtherField)
		}
	}
	if s.signupActs() != 0 || s.signupRows() != 0 {
		t.Errorf("acts = %d, rows = %d, want none", s.signupActs(), s.signupRows())
	}
}

func TestSignupAddressAdd_NeedsAnIdempotencyKey(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.addSignupAddress(s.signedInCookie(), "", signupBody(signupAddress))

	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	if got := decodeError(t, w).Message; got != "Send an Idempotency-Key header with the address." {
		t.Errorf("message = %q, want %q", got, "Send an Idempotency-Key header with the address.")
	}
	if s.signupRows() != 0 {
		t.Errorf("rows = %d, want none", s.signupRows())
	}
}

func TestSignupAddressAdd_RefusesWithoutASession(t *testing.T) {
	s := newOpsStack(t, false)

	w := s.addSignupAddress("", "signup-key-1", signupBody(signupAddress))

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
	if s.signupActs() != 0 || s.signupRows() != 0 {
		t.Errorf("acts = %d, rows = %d, want none", s.signupActs(), s.signupRows())
	}
}
