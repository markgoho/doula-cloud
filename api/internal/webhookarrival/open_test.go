package webhookarrival_test

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/webhookarrival"
)

const (
	openEventID   = "evt_1"
	liveSigner    = "signed live"
	sandboxSigner = "signed in the Sandbox"
)

type openEvent struct {
	id       string
	livemode bool
}

func openRequest(t *testing.T, body string) *http.Request {
	r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/webhook", strings.NewReader(body))
	r.Header.Set("Stripe-Signature", "t=1,v1=abc")
	return r
}

func identify(e openEvent) (string, bool) { return e.id, e.livemode }

func TestOpenStripe(t *testing.T) {
	verifyOK := func(body []byte, sig, _ string) (openEvent, error) {
		if sig != "t=1,v1=abc" || string(body) != "{}" {
			t.Fatalf("verify got body %q signature %q", body, sig)
		}
		return openEvent{id: openEventID, livemode: false}, nil
	}
	verifyBad := func([]byte, string, string) (openEvent, error) { return openEvent{}, errors.New("bad signature") }

	cases := []struct {
		name   string
		body   string
		mode   stripemode.Mode
		verify func([]byte, string, string) (openEvent, error)
		wantOK bool
		status int
		msg    string
	}{
		{"verified event in the keys' mode", "{}", stripemode.Test, verifyOK, true, http.StatusOK, ""},
		{"no key configured matches any mode", "{}", "", verifyOK, true, http.StatusOK, ""},
		{"body over the bound", strings.Repeat("x", webhookarrival.MaxBodyBytes+1), stripemode.Test, verifyOK, false, http.StatusBadRequest, "We couldn't read this request"},
		{"signature refused", "{}", stripemode.Test, verifyBad, false, http.StatusBadRequest, "The signature doesn't match"},
		{"livemode mismatch", "{}", stripemode.Live, verifyOK, false, http.StatusBadRequest, "Event mode doesn't match the Stripe keys"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			_, _, ok := webhookarrival.OpenStripe(rec, openRequest(t, tc.body), "payments: test webhook", stripemode.Webhook{Modes: stripemode.Same(tc.mode)}, tc.verify, identify)
			if ok != tc.wantOK {
				t.Fatalf("ok = %v, want %v", ok, tc.wantOK)
			}
			if rec.Code != tc.status {
				t.Fatalf("status = %d, want %d", rec.Code, tc.status)
			}
			if !strings.Contains(rec.Body.String(), tc.msg) {
				t.Fatalf("body = %q, want it to contain %q", rec.Body.String(), tc.msg)
			}
		})
	}
}

// Each account signs with its own secret, and the secret that verified an
// event says which account's mode it has to be in (#4710).
func TestOpenStripe_TakesEventsFromBothAccounts(t *testing.T) {
	hook := stripemode.Webhook{
		Secrets: stripemode.Pair[string]{Main: liveSigner, Testing: sandboxSigner},
		Modes:   stripemode.Pair[stripemode.Mode]{Main: stripemode.Live, Testing: stripemode.Test},
	}
	for _, tc := range []struct {
		name, signedBy string
		livemode       bool
		want           stripemode.Origin
		status         int
	}{
		{"live", liveSigner, true, stripemode.Origin{}, http.StatusOK},
		{"Sandbox", sandboxSigner, false, stripemode.Origin{Testing: true}, http.StatusOK},
		{"a live event signed by the Sandbox", sandboxSigner, true, stripemode.Origin{Testing: true}, http.StatusBadRequest},
		{"a test event signed by the live account", liveSigner, false, stripemode.Origin{}, http.StatusBadRequest},
		{"neither secret", "other", true, stripemode.Origin{}, http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			_, origin, ok := webhookarrival.OpenStripe(rec, openRequest(t, "{}"), "test", hook,
				func(_ []byte, _, secret string) (openEvent, error) {
					if secret != tc.signedBy {
						return openEvent{}, errors.New("bad signature")
					}
					return openEvent{id: openEventID, livemode: tc.livemode}, nil
				}, identify)
			if ok != (tc.status == http.StatusOK) || rec.Code != tc.status || origin != tc.want {
				t.Fatalf("ok = %v, status = %d, origin = %+v, want %d and %+v", ok, rec.Code, origin, tc.status, tc.want)
			}
		})
	}
}
