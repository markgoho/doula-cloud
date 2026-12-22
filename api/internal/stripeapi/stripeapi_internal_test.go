package stripeapi

import (
	"bytes"
	"context"
	"errors"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stripe/stripe-go/v86"
)

const personal = "Jane Client"

func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var logged bytes.Buffer
	original := log.Writer()
	log.SetOutput(&logged)
	t.Cleanup(func() { log.SetOutput(original) })
	return &logged
}

func stripeAnswering(t *testing.T, status int, body string) *stripe.Client {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Request-Id", "req_1")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return newClient("sk_test_1", stripe.BackendConfig{URL: new(server.URL), MaxNetworkRetries: new(int64(0))})
}

func TestNewClient_AFailedCallNamesTheErrorAndNotWhatStripeAnswered(t *testing.T) {
	cancel := func(c *stripe.Client) error {
		_, err := c.V1PaymentIntents.Cancel(context.Background(), "pi_1", nil)
		return err //nolint:wrapcheck // the test reads the client's own error
	}
	account := func(c *stripe.Client) error {
		_, err := c.V2CoreAccounts.Retrieve(context.Background(), "acct_1", nil)
		return err //nolint:wrapcheck // the test reads the client's own error
	}
	cases := []struct {
		name   string
		status int
		body   string
		call   func(*stripe.Client) error
		want   string
	}{
		{
			"a refused PaymentIntent", http.StatusBadRequest,
			`{"error":{"type":"invalid_request_error","code":"payment_intent_unexpected_state","message":"` + personal + `","payment_intent":{"id":"pi_1","client_secret":"pi_1_secret_x","last_payment_error":{"payment_method":{"billing_details":{"name":"` + personal + `"}}}}}}`,
			cancel, `stripe status 400, type "invalid_request_error", code "payment_intent_unexpected_state"`,
		},
		{
			"a refused v2 call", http.StatusBadRequest,
			`{"error":{"code":"invalid_fields","message":"` + personal + `"}}`,
			account, `stripe status 400, code "invalid_fields", request req_1`,
		},
		{"an answer that is not JSON", http.StatusBadGateway, "<p>" + personal + "</p>", cancel, "stripe answer not usable"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			logged := captureLog(t)
			err := tc.call(stripeAnswering(t, tc.status, tc.body))
			if err == nil {
				t.Fatal("the call succeeded")
			}
			for where, text := range map[string]string{"error": err.Error(), "log": logged.String()} {
				if !strings.Contains(text, tc.want) {
					t.Errorf("%s = %q, want it to contain %q", where, text, tc.want)
				}
				if strings.Contains(text, personal) || strings.Contains(text, "_secret_") {
					t.Errorf("%s = %q, want nothing Stripe holds about a person", where, text)
				}
			}
		})
	}
}

func TestNewClient_AnUnreachableStripeKeepsTheCause(t *testing.T) {
	captureLog(t)
	ctx, stop := context.WithCancel(t.Context())
	stop()
	_, err := NewClient("sk_test_1").V1PaymentIntents.Retrieve(ctx, "pi_1", nil)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("error = %v, want the context's own", err)
	}
	if want := "stripe not reached: context canceled"; err.Error() != want {
		t.Errorf("error = %q, want %q", err, want)
	}
}

type refusingBackend struct {
	stripe.Backend
	err error
}

func (b refusingBackend) CallStreaming(string, string, string, stripe.ParamsContainer, stripe.StreamingLastResponseSetter) error {
	return b.err
}

func (b refusingBackend) CallMultipart(string, string, string, string, *bytes.Buffer, *stripe.Params, stripe.LastResponseSetter) error {
	return b.err
}

func (b refusingBackend) CallRaw(string, string, string, []byte, *stripe.Params, stripe.LastResponseSetter) error {
	return b.err
}

func TestBackend_TheCallsNothingUsesYetAreCoveredToo(t *testing.T) {
	captureLog(t)
	b := backend{Backend: refusingBackend{err: &stripe.Error{Msg: personal}}}
	for name, err := range map[string]error{
		"streaming": b.CallStreaming(http.MethodGet, "/v1/x", "", nil, nil),
		"raw":       b.CallRaw(http.MethodPost, "/v1/x", "", nil, nil, nil),
		"multipart": b.CallMultipart(http.MethodPost, "/v1/files", "", "", nil, nil, nil),
	} {
		if err == nil || strings.Contains(err.Error(), personal) {
			t.Errorf("%s error = %v, want one without Stripe's message", name, err)
		}
	}
}

func TestNewClient_ASuccessfulCallLogsNothing(t *testing.T) {
	logged := captureLog(t)
	intent, err := stripeAnswering(t, http.StatusOK, `{"id":"pi_1"}`).V1PaymentIntents.Retrieve(t.Context(), "pi_1", nil)
	if err != nil || intent.ID != "pi_1" {
		t.Fatalf("retrieve = %v, %v", intent, err)
	}
	if logged.Len() != 0 {
		t.Errorf("log = %q, want nothing", logged)
	}
}
