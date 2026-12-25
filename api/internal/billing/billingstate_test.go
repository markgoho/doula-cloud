package billing_test

import (
	"net/http"
	"strconv"
	"testing"
)

// A sale is counted toward a state's sales tax by where it was billed (#388).
func TestPostPurchaseWebhookHandler_KeepsTheStateThePurchaseWasBilledTo(t *testing.T) {
	address := func(country, state string) map[string]any {
		return map[string]any{"address": map[string]any{"country": country, "state": state}}
	}
	cases := map[string]struct {
		details any
		want    string
	}{
		"a state":                    {details: address("US", "OH"), want: "OH"},
		"a state in lower case":      {details: address("US", " oh"), want: "OH"},
		"a state written out":        {details: address("US", "Ohio")},
		"a province":                 {details: address("CA", "ON")},
		"an address with no state":   {details: address("US", "")},
		"details without an address": {details: map[string]any{"email": "owner@example.test"}},
		"no details":                 {},
	}
	n := 0
	for name, tc := range cases {
		n++
		t.Run(name, func(t *testing.T) {
			e := newWebhookEnv(t)
			session := map[string]any{
				"id":                 stripeTestSessionID,
				objectKey:            stripeObjectCheckoutSession,
				paymentStatusKey:     paidStatus,
				failingSubtotal:      seedUnitPriceCents,
				failingPaymentIntent: stripeTestPaymentIntentID,
				metadataKey:          map[string]any{practiceIDKey: e.Practice, quantityKey: "1"},
			}
			if tc.details != nil {
				session["customer_details"] = tc.details
			}
			e.deliver(buildEventPayload(t, "evt_state_"+strconv.Itoa(n), stripeEventTypeCheckoutCompleted, session), webhookTestSecret, http.StatusOK)

			var got string
			if err := e.DB.Admin.QueryRowContext(t.Context(),
				`SELECT COALESCE(billing_state, '') FROM credit_ledger WHERE practice_id = $1 AND origin = 'purchase'`, e.Practice,
			).Scan(&got); err != nil {
				t.Fatalf("query billing state: %v", err)
			}
			if got != tc.want {
				t.Errorf("billing_state = %q, want %q", got, tc.want)
			}
		})
	}
}
