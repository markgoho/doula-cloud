package clearinghouse_test

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/webhookarrival"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// #nosec G101 -- a test signing secret: "whsec_" and the base64 of "test-clearinghouse-secret-key"
const secret = "whsec_dGVzdC1jbGVhcmluZ2hvdXNlLXNlY3JldC1rZXk="

var deliveredAt = time.Date(2026, 12, 15, 14, 0, 0, 0, time.UTC)

const enrollmentActivated = `{"id":"evt_1","object":"v1.event","environment":"PRODUCTION","created":"2026-12-15T13:59:00Z","type":"enrollment.activated","resource":{"id":"enr-1","type":"enrollment"},"relatedResources":[{"id":"enr-1","type":"enrollment"}]}`

type intake struct {
	t        *testing.T
	db       *testdb.DB
	fake     *clearinghouse.Fake
	registry *clearinghouse.Registry
	srv      *httptest.Server
}

func newIntake(t *testing.T, mode clearinghouse.Mode, webhookSecret string) *intake {
	t.Helper()
	in := &intake{t: t, db: testdb.New(t), fake: clearinghouse.NewFake(), registry: clearinghouse.NewRegistry()}
	handler := webhookarrival.Record(in.db.App, webhookarrival.Stedi,
		clearinghouse.WebhookHandler(in.db.App, in.fake, webhookSecret, mode, in.registry))
	in.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r.WithContext(clock.Into(r.Context(), func() time.Time { return deliveredAt })))
	}))
	t.Cleanup(in.srv.Close)
	return in
}

func (in *intake) deliver(id, body string, sign func(http.Header)) int {
	in.t.Helper()
	req, err := http.NewRequestWithContext(context.Background(), http.MethodPost, in.srv.URL, bytes.NewReader([]byte(body)))
	if err != nil {
		in.t.Fatalf("request: %v", err)
	}
	header, err := clearinghouse.SignWebhook(secret, id, deliveredAt, []byte(body))
	if err != nil {
		in.t.Fatalf("sign: %v", err)
	}
	if sign != nil {
		sign(header)
	}
	req.Header = header
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		in.t.Fatalf("post: %v", err)
	}
	_ = resp.Body.Close()
	return resp.StatusCode
}

func (in *intake) processed() int {
	in.t.Helper()
	var n int
	if err := in.db.Admin.QueryRowContext(context.Background(), `SELECT count(*) FROM clearinghouse_webhook_events`).Scan(&n); err != nil {
		in.t.Fatalf("count processed: %v", err)
	}
	return n
}

func (in *intake) lastOutcome() string {
	in.t.Helper()
	rows := testdb.WebhookArrivals(in.t, in.db)
	if len(rows) == 0 {
		in.t.Fatal("no arrival recorded")
	}
	last := rows[len(rows)-1]
	if last.Route != "stedi" {
		in.t.Fatalf("route = %q, want stedi", last.Route)
	}
	return last.Outcome
}

func TestWebhook_RefusesWhatItCannotVerify(t *testing.T) {
	tamper := map[string]func(http.Header){
		"a signature from another secret": func(h http.Header) {
			other, _ := clearinghouse.SignWebhook("whsec_b3RoZXI=", msg1, deliveredAt, []byte(enrollmentActivated))
			h.Set("webhook-signature", other.Get("webhook-signature"))
		},
		"no signature":        func(h http.Header) { h.Del("webhook-signature") },
		"a timestamp too old": func(h http.Header) { h.Set("webhook-timestamp", "1700000000") },
	}
	for name, change := range tamper {
		t.Run(name, func(t *testing.T) {
			in := newIntake(t, clearinghouse.Test, secret)
			in.registry.Register(clearinghouse.KindEnrollmentChanged, func(context.Context, clearinghouse.Event) (clearinghouse.Apply, error) {
				t.Error("a handler ran for an unverified delivery")
				return clearinghouse.NoChange, nil
			})
			if got := in.deliver(msg1, enrollmentActivated, change); got != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400", got)
			}
			if got := in.lastOutcome(); got != string(webhookarrival.SignatureRefused) {
				t.Errorf("outcome = %q, want signature_refused", got)
			}
			if in.processed() != 0 {
				t.Error("an unverified delivery was recorded as processed")
			}
		})
	}
}

func TestWebhook_RefusesABodyOverTheLimit(t *testing.T) {
	in := newIntake(t, "", secret)
	if got := in.deliver(msg1, strings.Repeat("x", webhookarrival.MaxBodyBytes+1), nil); got != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", got)
	}
	if got := in.lastOutcome(); got != string(webhookarrival.BodyRefused) {
		t.Errorf("outcome = %q, want body_refused", got)
	}
}

func TestWebhook_RefusesEveryDeliveryWhenNoSecretIsConfigured(t *testing.T) {
	in := newIntake(t, "", "")
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", got)
	}
	if got := in.lastOutcome(); got != string(webhookarrival.SignatureRefused) {
		t.Errorf("outcome = %q, want signature_refused", got)
	}
}

func TestWebhook_RefusesAnEventFromTheOtherAccount(t *testing.T) {
	in := newIntake(t, clearinghouse.Test, secret)
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400 for a PRODUCTION event on a test key", got)
	}
	if got := in.lastOutcome(); got != string(webhookarrival.LivemodeRefused) {
		t.Errorf("outcome = %q, want livemode_refused", got)
	}
}

func TestWebhook_RefusesAVerifiedBodyThatIsNotAnEvent(t *testing.T) {
	in := newIntake(t, "", secret)
	if got := in.deliver("msg_1", `{"hello":"world"}`, nil); got != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", got)
	}
	if got := in.lastOutcome(); got != string(webhookarrival.PayloadRefused) {
		t.Errorf("outcome = %q, want payload_refused", got)
	}
}

func TestWebhook_IgnoresAnEventKindNothingIsRegisteredFor(t *testing.T) {
	in := newIntake(t, "", secret)
	for _, body := range []string{
		`{"id":"evt_p","type":"event.ping","resource":{"id":"dst-1","type":"destination"}}`,
		`{"id":"evt_u","type":"payment.updated","resource":{"id":"pay-1","type":"payment"}}`,
		`{"id":"evt_o","type":"transaction.processed","resource":{"id":"t-1","type":"transaction"},"relatedResources":[{"id":"t-1","type":"transaction.x12.837"}]}`,
	} {
		if got := in.deliver("msg_"+body[7:12], body, nil); got != http.StatusOK {
			t.Fatalf("status = %d for %s, want 200", got, body)
		}
		if got := in.lastOutcome(); got != string(webhookarrival.Dropped) {
			t.Errorf("outcome = %q, want dropped", got)
		}
	}
	if in.processed() != 0 {
		t.Error("an ignored event was recorded as processed")
	}
}

func TestWebhook_AppliesADuplicateDeliveryOnce(t *testing.T) {
	in := newIntake(t, clearinghouse.Production, secret)
	var fetched, applied int
	in.registry.Register(clearinghouse.KindEnrollmentChanged, func(ctx context.Context, ev clearinghouse.Event) (clearinghouse.Apply, error) {
		fetched++
		e, err := in.fake.RetrieveEnrollment(ctx, ev.EnrollmentID)
		if err != nil {
			return nil, fmt.Errorf("fetch enrollment: %w", err)
		}
		return func(ctx context.Context, tx *sql.Tx) error {
			applied++
			_, err := tx.ExecContext(ctx, `SELECT $1::text`, e.ID)
			return err //nolint:wrapcheck // a test's own statement
		}, nil
	})
	for range 3 {
		if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusOK {
			t.Fatalf("status = %d, want 200", got)
		}
	}
	if applied != 1 {
		t.Errorf("applied %d times, want once", applied)
	}
	if in.processed() != 1 {
		t.Errorf("processed rows = %d, want 1", in.processed())
	}
	if calls := in.fake.Calls(clearinghouse.MethodRetrieveEnrollment); len(calls) == 0 || calls[0].Arg != enr1 {
		t.Errorf("fetches = %+v, want the enrollment the event names", calls)
	}
}

func TestWebhook_ARetryAfterAFailedFetchStillApplies(t *testing.T) {
	in := newIntake(t, "", secret)
	var applied int
	failing := true
	in.registry.Register(clearinghouse.KindEnrollmentChanged, func(context.Context, clearinghouse.Event) (clearinghouse.Apply, error) {
		if failing {
			return nil, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: "down"}
		}
		return func(context.Context, *sql.Tx) error { applied++; return nil }, nil
	})
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500 so the clearinghouse retries", got)
	}
	if in.processed() != 0 {
		t.Fatal("a failed fetch was recorded as processed")
	}
	failing = false
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusOK || applied != 1 {
		t.Errorf("redelivery: status %d, applied %d, want 200 and once", got, applied)
	}
}

func TestWebhook_AFailedApplyRollsBackTheRecordSoTheRetryApplies(t *testing.T) {
	in := newIntake(t, "", secret)
	attempts := 0
	in.registry.Register(clearinghouse.KindEnrollmentChanged, func(context.Context, clearinghouse.Event) (clearinghouse.Apply, error) {
		return func(context.Context, *sql.Tx) error {
			attempts++
			if attempts == 1 {
				return errors.New("write failed")
			}
			return nil
		}, nil
	})
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", got)
	}
	if in.processed() != 0 {
		t.Fatal("a failed apply left the delivery recorded as processed")
	}
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusOK || in.processed() != 1 {
		t.Errorf("redelivery: status %d, processed %d, want 200 and 1", got, in.processed())
	}
}

func TestWebhook_AHandlerWithNothingToApplyStillRecordsTheDelivery(t *testing.T) {
	in := newIntake(t, "", secret)
	in.registry.Register(clearinghouse.KindEnrollmentChanged, func(context.Context, clearinghouse.Event) (clearinghouse.Apply, error) {
		return clearinghouse.NoChange, nil
	})
	if got := in.deliver(msg1, enrollmentActivated, nil); got != http.StatusOK || in.processed() != 1 {
		t.Errorf("status %d, processed %d, want 200 and 1", got, in.processed())
	}
}

func TestRegistry_ListsWhatIsRegistered(t *testing.T) {
	r := clearinghouse.NewRegistry()
	r.Register(clearinghouse.KindRemittance, func(context.Context, clearinghouse.Event) (clearinghouse.Apply, error) {
		return clearinghouse.NoChange, nil
	})
	if got := r.Handled(); len(got) != 1 || got[0] != clearinghouse.KindRemittance {
		t.Errorf("Handled = %v, want [remittance]", got)
	}
}
