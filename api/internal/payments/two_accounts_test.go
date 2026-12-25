package payments_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

func markForTesting(t *testing.T, db *testdb.DB, practiceID string, forTesting bool) {
	t.Helper()
	testdb.Exec(t, db, `UPDATE practices SET for_testing = $2 WHERE id = $1`, practiceID, forTesting)
}

// #4710: whatever a Practice asks of Stripe goes to the account it is on, and
// nothing goes to the other.
func TestStripe_IsAskedOnTheAccountThePracticeIsOn(t *testing.T) {
	const onboarding, status, refund, void = "onboarding", "the connection's status", "a card Refund", "a void"
	for _, act := range []string{onboarding, status, refund, void} {
		for _, forTesting := range []bool{true, false} {
			name := act + ", regular"
			if forTesting {
				name = act + ", for testing"
			}
			t.Run(name, func(t *testing.T) {
				main, sandbox := payments.NewFakeClient(), payments.NewFakeClient()
				opts := []envOption{withStripe(main), func(s *envSpec) { s.sandbox = sandbox }, withDeclaredWebsite(fixtureOwnSiteURL)}
				if act != onboarding {
					opts = append(opts, connected())
				}
				e := newEnv(t, opts...)
				markForTesting(t, e.DB, e.Practice.ID, forTesting)
				main.Calls, sandbox.Calls = nil, nil

				switch act {
				case onboarding:
					e.expect(http.MethodPost, connectPath, http.StatusOK)
				case status:
					e.expect(http.MethodGet, connectPath, http.StatusOK)
				case refund:
					_, invoiceID, paymentID := e.seedCardPayment("pi_two_accounts")
					e.refund(invoiceID, paymentID, payments.RefundPaymentRequest{AmountCents: 100})
				case void:
					_, engagementID := testdb.SeedEngagement(t, e.DB, e.Practice.ID)
					contractID := seedSignedContract(t, e.DB, engagementID)
					invoiceID := seedInvoice(t, e.DB, e.Practice.ID, contractID, "", invoiceStatusOpen, 5000, time.Now())
					testdb.Exec(t, e.DB, `UPDATE invoices SET stripe_payment_intent_id = 'pi_two_accounts' WHERE id = $1`, invoiceID)
					e.expect(http.MethodPost, "/invoices/"+invoiceID+"/void", http.StatusOK)
				}

				asked, other := main, sandbox
				if forTesting {
					asked, other = sandbox, main
				}
				if len(asked.Calls) == 0 || len(other.Calls) != 0 {
					t.Fatalf("its account got %d calls and the other %d, want some and none", len(asked.Calls), len(other.Calls))
				}
			})
		}
	}
}

func TestClientGetPayment_HandsOutTheKeyOfTheAccountThePracticeIsOn(t *testing.T) {
	const sandboxKey = "pk_test_sandbox"
	for uid, forTesting := range map[string]bool{"pay-on-live": false, "pay-on-sandbox": true} {
		w := newPayWorld(t, uid)
		markForTesting(t, w.db, w.me.practiceID, forTesting)
		main, sandbox := payments.NewFakeClient(), payments.NewFakeClient()
		mux := paymentsMux(w.db, stripemode.Pair[payments.Client]{Main: main, Testing: sandbox}, tasknudge.NoOpEnqueuer{},
			stripemode.Pair[string]{Main: testPublishableKey, Testing: sandboxKey})
		w.srv = httptest.NewServer(mux)
		t.Cleanup(w.srv.Close)
		invoiceID := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "", invoiceStatusOpen, 5000, time.Now())

		status, body := w.get(t, invoiceID)
		var out payments.ClientPaymentResponse
		if err := json.Unmarshal([]byte(body), &out); err != nil || status != http.StatusOK {
			t.Fatalf("status = %d, body %s: %v", status, body, err)
		}
		wantKey, asked, other := testPublishableKey, main, sandbox
		if forTesting {
			wantKey, asked, other = sandboxKey, sandbox, main
		}
		if out.PublishableKey != wantKey || len(asked.Calls) != 1 || len(other.Calls) != 0 {
			t.Errorf("for testing %v: key %q, its account got %d calls and the other %d; want %q, 1 and 0", forTesting, out.PublishableKey, len(asked.Calls), len(other.Calls), wantKey)
		}
	}
}

// An event acts only on a Practice on the account it came from. The other
// kind of Practice reads as one nobody has: acknowledged and dropped.
func TestWebhooks_AnEventActsOnlyOnAPracticeOnItsAccount(t *testing.T) {
	const liveSigner, sandboxSigner, accountID, intentID = "signed live", "signed in the Sandbox", "acct_two_accounts", "pi_two_accounts"
	hook := stripemode.Webhook{Secrets: stripemode.Pair[string]{Main: liveSigner, Testing: sandboxSigner}}
	hook.Modes.Main, hook.Modes.Testing = stripemode.Live, stripemode.Test
	for _, tc := range []struct {
		name                   string
		live, forTesting, acts bool
	}{
		{"live, regular", true, false, true},
		{"Sandbox, for testing", false, true, true},
		{"live, for testing", true, true, false},
		{"Sandbox, regular", false, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := testdb.New(t)
			practiceID := testdb.SeedPractice(t, db, "Two Accounts")
			seedConnectAccountWithCardStatus(t, db, practiceID, accountID, "pending")
			markForTesting(t, db, practiceID, tc.forTesting)
			_, engagementID := testdb.SeedEngagement(t, db, practiceID)
			contractID := seedSignedContract(t, db, engagementID)
			invoiceID := seedInvoice(t, db, practiceID, contractID, "", invoiceStatusOpen, 5000, time.Now())
			testdb.Exec(t, db, `UPDATE invoices SET stripe_payment_intent_id = $2 WHERE id = $1`, invoiceID, intentID)

			main, sandbox := activeAccountClient(), activeAccountClient()
			mux := http.NewServeMux()
			mux.Handle("POST /stripe/connect-webhook", payments.PostConnectWebhookHandler(db.App, stripemode.Same(plainClient()), hook, tasknudge.NoOpEnqueuer{}))
			mux.Handle("POST /stripe/account-webhook", payments.PostAccountWebhookHandler(db.App, stripemode.Pair[payments.Client]{Main: main, Testing: sandbox}, hook, tasknudge.NoOpEnqueuer{}))
			srv := httptest.NewServer(mux)
			t.Cleanup(srv.Close)

			paid, status, secret := paymentSucceededPayload(t, "evt_two_paid", accountID, intentID), capabilityStatusPayload(t, "evt_two_status", accountID), sandboxSigner
			if tc.live {
				paid, status, secret = asLive(t, paid), asLive(t, status), liveSigner
			}
			for path, payload := range map[string][]byte{"/stripe/connect-webhook": paid, "/stripe/account-webhook": status} {
				signed := stripe.GenerateTestSignedPayload(&stripe.UnsignedPayload{Payload: payload, Secret: secret})
				reqtest.ExpectStatus(t, http.MethodPost, srv.URL+path, http.StatusOK, reqtest.Body("", payload), reqtest.Header("Stripe-Signature", signed.Header))
			}

			wantInvoice, wantCard := invoiceStatusOpen, "pending"
			if tc.acts {
				wantInvoice, wantCard = invoiceStatusPaid, "active"
			}
			if got := testdb.Scalar[string](t, db.Admin, `SELECT status FROM invoices WHERE id = $1`, invoiceID); got != wantInvoice {
				t.Errorf("Invoice = %q, want %q", got, wantInvoice)
			}
			if card, _, _, _ := connectState(t, db, practiceID); card != wantCard {
				t.Errorf("card payments = %q, want %q", card, wantCard)
			}
			asked, other := sandbox, main
			if tc.live {
				asked, other = main, sandbox
			}
			if len(asked.fetched) != 1 || len(other.fetched) != 0 {
				t.Errorf("the event's account was asked %d times and the other %d, want 1 and 0", len(asked.fetched), len(other.fetched))
			}
		})
	}
}
