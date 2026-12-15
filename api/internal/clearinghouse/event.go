package clearinghouse

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Kind is what happened, in DoulaCloud's terms. The webhook registry is keyed
// by it, so a clearinghouse's own event names stay inside its adapter.
type Kind string

// The kinds of event a handler can register for.
const (
	// KindPing is the clearinghouse checking the endpoint; it needs no handler.
	KindPing Kind = "ping"
	// KindEnrollmentChanged: an enrollment's status, tasks or documents
	// changed, including going live or being rejected. The event is thin;
	// the handler calls RetrieveEnrollment(ev.EnrollmentID).
	KindEnrollmentChanged Kind = "enrollment_changed"
	// KindEnrollmentTask: a task on an enrollment was assigned, completed or
	// deleted. The handler calls RetrieveEnrollment(ev.EnrollmentID).
	KindEnrollmentTask Kind = "enrollment_task"
	// KindClaimAcknowledgment: a payer's acceptance or rejection of a claim
	// arrived. The handler calls RetrieveClaimAcknowledgment(ev.TransactionID).
	KindClaimAcknowledgment Kind = "claim_acknowledgment"
	// KindRemittance: a payment arrived. The handler calls
	// RetrieveRemittance(ev.TransactionID).
	KindRemittance Kind = "remittance"
)

// Event is one verified delivery.
type Event struct {
	// ID identifies the delivery; a redelivery carries the same one.
	ID string
	// Kind is empty for an event type DoulaCloud has no use for.
	Kind Kind
	// Name is the clearinghouse's own name for the event, for logs.
	Name string
	// Environment is the mode the sender says the event belongs to; empty
	// when it says none.
	Environment Mode
	// EnrollmentID names the enrollment, for the two enrollment kinds.
	EnrollmentID string
	// TransactionID names the response to fetch, for the two claim kinds.
	TransactionID string
	// CreatedAt is when the sender made the event, zero when it says none.
	CreatedAt time.Time
}

// WebhookTolerance is how far a delivery's timestamp may be from now. The
// clearinghouse documents none and retries for 48 hours, so this is
// Standard Webhooks' own default; a refusal for it is logged by outcome so it
// can be tuned.
const WebhookTolerance = 5 * time.Minute

// The refusals VerifyWebhook gives.
var (
	ErrNoSecret       = errors.New("clearinghouse: no webhook secret is configured")
	ErrBadSecret      = errors.New("clearinghouse: the webhook secret is not a signing secret")
	ErrBadSignature   = errors.New("clearinghouse: the webhook signature does not match")
	ErrStaleTimestamp = errors.New("clearinghouse: the webhook timestamp is outside the tolerance")
	ErrMalformedEvent = errors.New("clearinghouse: the webhook body is not an event")
)

// verifyStandardWebhook checks the Standard Webhooks signature: HMAC-SHA256
// over "id.timestamp.body" with the secret's decoded key, against every
// "v1," entry of the signature header (more than one while a secret rotates).
func verifyStandardWebhook(header http.Header, body []byte, secret string, now time.Time) error {
	if strings.TrimSpace(secret) == "" {
		return ErrNoSecret
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(strings.TrimSpace(secret), "whsec_"))
	if err != nil || len(key) == 0 {
		return ErrBadSecret
	}
	id, stamp, signatures := header.Get("webhook-id"), header.Get("webhook-timestamp"), header.Get("webhook-signature")
	seconds, err := strconv.ParseInt(stamp, 10, 64)
	if id == "" || err != nil || signatures == "" {
		return ErrBadSignature
	}
	if delta := now.Sub(time.Unix(seconds, 0)); delta > WebhookTolerance || delta < -WebhookTolerance {
		return ErrStaleTimestamp
	}
	want := signWebhook(key, id, stamp, body)
	for entry := range strings.FieldsSeq(signatures) {
		version, encoded, ok := strings.Cut(entry, ",")
		if !ok || version != "v1" {
			continue
		}
		got, err := base64.StdEncoding.DecodeString(encoded)
		if err == nil && hmac.Equal(got, want) {
			return nil
		}
	}
	return ErrBadSignature
}

func signWebhook(key []byte, id, stamp string, body []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(id + "." + stamp + "."))
	mac.Write(body)
	return mac.Sum(nil)
}

// SignWebhook returns the headers a clearinghouse delivery of body carries,
// for tests and the local stack to send a delivery that verifies.
func SignWebhook(secret, id string, at time.Time, body []byte) (http.Header, error) {
	key, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(strings.TrimSpace(secret), "whsec_"))
	if err != nil || len(key) == 0 {
		return nil, ErrBadSecret
	}
	stamp := strconv.FormatInt(at.Unix(), 10)
	header := http.Header{}
	header.Set("webhook-id", id)
	header.Set("webhook-timestamp", stamp)
	header.Set("webhook-signature", "v1,"+base64.StdEncoding.EncodeToString(signWebhook(key, id, stamp, body)))
	return header, nil
}

// VerifyEvent is VerifyWebhook for an adapter that signs as Standard Webhooks
// does and delivers the thin envelope Stedi's event destinations send.
func VerifyEvent(header http.Header, body []byte, secret string, now time.Time) (Event, error) {
	if err := verifyStandardWebhook(header, body, secret, now); err != nil {
		return Event{}, err
	}
	return parseEnvelope(header.Get("webhook-id"), body)
}

type envelope struct {
	Type        string `json:"type"`
	Environment string `json:"environment"`
	Created     string `json:"created"`
	Resource    struct {
		ID   string `json:"id"`
		Type string `json:"type"`
	} `json:"resource"`
	Related []struct {
		ID   string `json:"id"`
		Type string `json:"type"`
	} `json:"relatedResources"`
}

// The related-resource types a processed transaction names. They are the
// clearinghouse's labels for a payer response, not something this code reads.
const (
	relatedAcknowledgment = "transaction.x12.277"
	relatedRemittance     = "transaction.x12.835"
)

func parseEnvelope(id string, body []byte) (Event, error) {
	var env envelope
	if err := json.Unmarshal(body, &env); err != nil || env.Type == "" {
		return Event{}, ErrMalformedEvent
	}
	ev := Event{ID: id, Name: env.Type, Environment: environmentOf(env.Environment)}
	if created, err := time.Parse(time.RFC3339, env.Created); err == nil {
		ev.CreatedAt = created
	}
	switch env.Type {
	case "event.ping":
		ev.Kind = KindPing
	case "enrollment.updated", "enrollment.activated", "enrollment.rejected":
		ev.Kind, ev.EnrollmentID = KindEnrollmentChanged, env.Resource.ID
	case "enrollment.task.assigned", "enrollment.task.completed", "enrollment.task.deleted":
		ev.Kind = KindEnrollmentTask
		for _, r := range env.Related {
			if r.Type == "enrollment" {
				ev.EnrollmentID = r.ID
			}
		}
		if ev.EnrollmentID == "" {
			return Event{}, fmt.Errorf("%w: a task event names no enrollment", ErrMalformedEvent)
		}
	case "transaction.processed":
		for _, r := range env.Related {
			switch r.Type {
			case relatedAcknowledgment:
				ev.Kind, ev.TransactionID = KindClaimAcknowledgment, r.ID
			case relatedRemittance:
				ev.Kind, ev.TransactionID = KindRemittance, r.ID
			}
		}
	}
	if ev.Kind == KindEnrollmentChanged && ev.EnrollmentID == "" {
		return Event{}, fmt.Errorf("%w: an enrollment event names no enrollment", ErrMalformedEvent)
	}
	return ev, nil
}

func environmentOf(s string) Mode {
	switch strings.ToUpper(strings.TrimSpace(s)) {
	case "":
		return ""
	case "PRODUCTION":
		return Production
	default:
		return Test
	}
}
