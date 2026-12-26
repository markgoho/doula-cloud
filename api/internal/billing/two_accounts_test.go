package billing_test

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/testdb"
)

const (
	liveSigner    = "signed live"
	sandboxSigner = "signed in the Sandbox"
)

// #4710: a Practice for testing buys Credits on the Sandbox, and every other
// Practice on the main account.
func TestPurchase_AsksTheStripeAccountThePracticeIsOn(t *testing.T) {
	for _, forTesting := range []bool{true, false} {
		sandbox := billing.NewFakeStripeClient()
		e := newEnv(t, func(s *envSpec) { s.sandbox = sandbox })
		testdb.Exec(t, e.DB, `UPDATE practices SET for_testing = $2 WHERE id = $1`, e.Practice.ID, forTesting)

		e.purchase("2")

		asked, other := e.Stripe, sandbox
		if forTesting {
			asked, other = sandbox, e.Stripe
		}
		if asked.CustomerCallCount() != 1 || len(asked.Calls()) != 1 {
			t.Errorf("for testing %v: its account got %d Customers and %d Checkouts, want 1 and 1", forTesting, asked.CustomerCallCount(), len(asked.Calls()))
		}
		if other.CustomerCallCount() != 0 || len(other.Calls()) != 0 {
			t.Errorf("for testing %v: the other account was asked", forTesting)
		}
	}
}

func TestPurchaseWebhook_AnEventCreditsOnlyAPracticeOnItsAccount(t *testing.T) {
	for _, tc := range []struct {
		name             string
		live, forTesting bool
		unknown          bool
		want, credited   int
	}{
		{"live, regular", true, false, false, http.StatusOK, 3},
		{"Sandbox, for testing", false, true, false, http.StatusOK, 3},
		{"live, for testing", true, true, false, http.StatusBadRequest, 0},
		{"Sandbox, regular", false, false, false, http.StatusBadRequest, 0},
		{"live, no such Practice", true, false, true, http.StatusBadRequest, 0},
		{"Sandbox, no such Practice", false, false, true, http.StatusOK, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newWebhookEnv(t)
			e.Srv.Close()
			mux := http.NewServeMux()
			mux.Handle("POST /stripe/webhook", billing.PostPurchaseWebhookHandler(e.DB.App, stripemode.Webhook{
				Secrets: stripemode.Pair[string]{Main: liveSigner, Testing: sandboxSigner},
				Modes:   stripemode.Pair[stripemode.Mode]{Main: stripemode.Live, Testing: stripemode.Test},
			}, stripemode.Same[billing.StripeClient](billing.NewFakeStripeClient())))
			e.Srv = httptest.NewServer(mux)
			t.Cleanup(e.Srv.Close)
			testdb.Exec(t, e.DB, `UPDATE practices SET for_testing = $2 WHERE id = $1`, e.Practice, tc.forTesting)

			practice := e.Practice
			if tc.unknown {
				practice = noSuchPractice
			}
			payload, secret := checkoutCompletedPayload(t, "evt_two_accounts", practice, 3, paidStatus), sandboxSigner
			if tc.live {
				payload, secret = bytes.Replace(payload, []byte("{"), []byte(`{"livemode":true,`), 1), liveSigner
			}
			e.deliver(payload, secret, tc.want)
			if got := e.credited(); got != tc.credited {
				t.Fatalf("credited = %d, want %d", got, tc.credited)
			}
		})
	}
}
