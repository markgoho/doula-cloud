// Package stripeapi builds the stripe-go client billing and payments share.
//
// stripe-go's own error text is the whole error Stripe answered with, as
// JSON. For a PaymentIntent that includes the payment method's billing
// details (the Client's name and email address) and the client secret. This
// client's errors carry the status, type, code, parameter and request id
// instead, which is enough to find the call in the Stripe Dashboard, and
// stripe-go's own logger is off because it prints the same JSON.
package stripeapi

import (
	"bytes"
	"errors"
	"fmt"
	"log"
	"net/url"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/httperr"
)

// NewClient is stripe.NewClient with errors that are safe to log.
func NewClient(apiKey string) *stripe.Client {
	return newClient(apiKey, stripe.BackendConfig{})
}

func newClient(apiKey string, config stripe.BackendConfig) *stripe.Client {
	config.LeveledLogger = &stripe.LeveledLogger{Level: stripe.LevelNull}
	backends := stripe.NewBackendsWithConfig(&config)
	for _, b := range []*stripe.Backend{&backends.API, &backends.Connect, &backends.Uploads, &backends.MeterEvents} {
		*b = backend{Backend: *b}
	}
	return stripe.NewClient(apiKey, stripe.WithBackends(backends)) //nolint:forbidigo // the one place the rule sends every other caller to
}

type backend struct {
	stripe.Backend
}

func (b backend) Call(method, path, key string, params stripe.ParamsContainer, v stripe.LastResponseSetter) error {
	return safe(method, path, b.Backend.Call(method, path, key, params, v))
}

func (b backend) CallStreaming(method, path, key string, params stripe.ParamsContainer, v stripe.StreamingLastResponseSetter) error {
	return safe(method, path, b.Backend.CallStreaming(method, path, key, params, v))
}

func (b backend) CallRaw(method, path, key string, body []byte, params *stripe.Params, v stripe.LastResponseSetter) error {
	return safe(method, path, b.Backend.CallRaw(method, path, key, body, params, v))
}

func (b backend) CallMultipart(method, path, key, boundary string, body *bytes.Buffer, params *stripe.Params, v stripe.LastResponseSetter) error {
	return safe(method, path, b.Backend.CallMultipart(method, path, key, boundary, body, params, v))
}

type callError struct {
	text  string
	cause error
}

func (e *callError) Error() string { return e.text }
func (e *callError) Unwrap() error { return e.cause }

// safe logs a failed call, in place of the stripe-go logger newClient turns
// off, and returns it with the same text.
func safe(method, path string, err error) error {
	if err == nil {
		return nil
	}
	failed := &callError{text: describe(err), cause: err}
	log.Printf("stripeapi: %s %s: %v", method, path, failed)
	return failed
}

func describe(err error) string {
	if e, ok := errors.AsType[*stripe.Error](err); ok {
		return fmt.Sprintf("stripe status %d, type %q, code %q, decline code %q, param %q, request %s",
			e.HTTPStatusCode, e.Type, e.Code, e.DeclineCode, e.Param, e.RequestID)
	}
	if e, ok := errors.AsType[*stripe.V2RawError](err); ok {
		return fmt.Sprintf("stripe status %d, code %q, request %s", e.HTTPStatusCode, e.Code, e.RequestID)
	}
	if _, ok := errors.AsType[*url.Error](err); ok {
		return "stripe not reached: " + httperr.WithoutURL(err).Error()
	}
	return fmt.Sprintf("stripe answer not usable (%T)", err)
}
