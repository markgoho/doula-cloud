package clearinghouse_test

import (
	"errors"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
)

func signed(t *testing.T, body string) http.Header {
	t.Helper()
	h, err := clearinghouse.SignWebhook(secret, msg1, deliveredAt, []byte(body))
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return h
}

func TestVerifyEvent_RefusesWhatDoesNotVerify(t *testing.T) {
	body := enrollmentActivated
	good := signed(t, body)
	rotated := good.Clone()
	rotated.Set("webhook-signature", "v1,AAAA "+good.Get("webhook-signature"))

	cases := []struct {
		name   string
		header http.Header
		body   string
		secret string
		now    time.Time
		want   error
	}{
		{"matches", good, body, secret, deliveredAt, nil},
		{"matches while a secret rotates", rotated, body, secret, deliveredAt, nil},
		{"within the tolerance", good, body, secret, deliveredAt.Add(clearinghouse.WebhookTolerance - time.Second), nil},
		{"a body changed in transit", good, body + " ", secret, deliveredAt, clearinghouse.ErrBadSignature},
		{"too old", good, body, secret, deliveredAt.Add(clearinghouse.WebhookTolerance + time.Second), clearinghouse.ErrStaleTimestamp},
		{"from the future", good, body, secret, deliveredAt.Add(-clearinghouse.WebhookTolerance - time.Second), clearinghouse.ErrStaleTimestamp},
		{"no secret", good, body, " ", deliveredAt, clearinghouse.ErrNoSecret},
		{"a secret that is not base64", good, body, "whsec_%%%", deliveredAt, clearinghouse.ErrBadSecret},
		{"a secret that decodes to nothing", good, body, "whsec_", deliveredAt, clearinghouse.ErrBadSecret},
		{"no headers", http.Header{}, body, secret, deliveredAt, clearinghouse.ErrBadSignature},
		{"a timestamp that is not a number", func() http.Header { h := good.Clone(); h.Set("webhook-timestamp", "soon"); return h }(), body, secret, deliveredAt, clearinghouse.ErrBadSignature},
		{"a signature of another version", func() http.Header { h := good.Clone(); h.Set("webhook-signature", "v2,AAAA"); return h }(), body, secret, deliveredAt, clearinghouse.ErrBadSignature},
		{"a signature that is not base64", func() http.Header { h := good.Clone(); h.Set("webhook-signature", "v1,%%%"); return h }(), body, secret, deliveredAt, clearinghouse.ErrBadSignature},
		{"a signature with no version", func() http.Header { h := good.Clone(); h.Set("webhook-signature", "AAAA"); return h }(), body, secret, deliveredAt, clearinghouse.ErrBadSignature},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := clearinghouse.VerifyEvent(c.header, []byte(c.body), c.secret, c.now)
			if !errors.Is(err, c.want) || (c.want == nil && err != nil) {
				t.Errorf("err = %v, want %v", err, c.want)
			}
		})
	}
}

func TestSignWebhook_RefusesASecretThatIsNotASigningSecret(t *testing.T) {
	if _, err := clearinghouse.SignWebhook("whsec_%%%", msg1, deliveredAt, nil); !errors.Is(err, clearinghouse.ErrBadSecret) {
		t.Errorf("err = %v, want ErrBadSecret", err)
	}
}

func TestVerifyEvent_NamesWhatHappenedInDoulaCloudTerms(t *testing.T) {
	cases := []struct {
		name string
		body string
		want clearinghouse.Event
	}{
		{"an enrollment going live", enrollmentActivated, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindEnrollmentChanged, Name: "enrollment.activated", Environment: clearinghouse.Production,
			EnrollmentID: enr1, CreatedAt: time.Date(2026, 12, 15, 13, 59, 0, 0, time.UTC),
		}},
		{"an enrollment rejected", `{"type":"enrollment.rejected","environment":"TEST","resource":{"id":"enr-2","type":"enrollment"}}`, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindEnrollmentChanged, Name: "enrollment.rejected", Environment: clearinghouse.Test, EnrollmentID: "enr-2",
		}},
		{"a task assigned names the enrollment it belongs to", `{"type":"enrollment.task.assigned","resource":{"id":"task-1","type":"enrollment.task"},"relatedResources":[{"id":"enr-3","type":"enrollment"}]}`, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindEnrollmentTask, Name: "enrollment.task.assigned", EnrollmentID: "enr-3",
		}},
		{"a payer's acknowledgment", `{"type":"transaction.processed","resource":{"id":"t-1","type":"transaction"},"relatedResources":[{"id":"t-1","type":"transaction.x12.277"},{"id":"ex-1","type":"execution"}]}`, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindClaimAcknowledgment, Name: txProcessed, TransactionID: "t-1",
		}},
		{"a payment", `{"type":"transaction.processed","resource":{"id":"t-2","type":"transaction"},"relatedResources":[{"id":"t-2","type":"transaction.x12.835"}]}`, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindRemittance, Name: txProcessed, TransactionID: "t-2",
		}},
		{"a ping", `{"type":"event.ping","resource":{"id":"dst-1","type":"destination"}}`, clearinghouse.Event{
			ID: msg1, Kind: clearinghouse.KindPing, Name: "event.ping",
		}},
		{"an outbound claim is no kind", `{"type":"transaction.processed","relatedResources":[{"id":"t-3","type":"transaction.x12.837"}]}`, clearinghouse.Event{
			ID: msg1, Name: txProcessed,
		}},
		{"an event type nobody asked for", `{"type":"payment.updated"}`, clearinghouse.Event{ID: "msg_1", Name: "payment.updated"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := clearinghouse.VerifyEvent(signed(t, c.body), []byte(c.body), secret, deliveredAt)
			if err != nil {
				t.Fatalf("err = %v", err)
			}
			if !got.CreatedAt.Equal(c.want.CreatedAt) {
				t.Errorf("CreatedAt = %v, want %v", got.CreatedAt, c.want.CreatedAt)
			}
			got.CreatedAt, c.want.CreatedAt = time.Time{}, time.Time{}
			if got != c.want {
				t.Errorf("event = %+v, want %+v", got, c.want)
			}
		})
	}
}

func TestVerifyEvent_RefusesABodyThatIsNotAnEventWeCanName(t *testing.T) {
	for name, body := range map[string]string{
		"not JSON":                               `nope`,
		"no type":                                `{"id":"evt_1"}`,
		"an enrollment event with no enrollment": `{"type":"enrollment.updated"}`,
		"a task event with no enrollment":        `{"type":"enrollment.task.assigned","relatedResources":[{"id":"x","type":"transaction"}]}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := clearinghouse.VerifyEvent(signed(t, body), []byte(body), secret, deliveredAt)
			if !errors.Is(err, clearinghouse.ErrMalformedEvent) {
				t.Errorf("err = %v, want ErrMalformedEvent", err)
			}
		})
	}
}

func TestMode_MatchesWhatItCanCheck(t *testing.T) {
	for _, c := range []struct {
		mode, env clearinghouse.Mode
		want      bool
	}{
		{"", clearinghouse.Production, true},
		{clearinghouse.Test, "", true},
		{clearinghouse.Test, clearinghouse.Test, true},
		{clearinghouse.Test, clearinghouse.Production, false},
		{clearinghouse.Production, clearinghouse.Test, false},
	} {
		if got := c.mode.Matches(c.env); got != c.want {
			t.Errorf("%q.Matches(%q) = %v, want %v", c.mode, c.env, got, c.want)
		}
	}
}
