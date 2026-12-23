package engagementrequest_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

// openDispute puts a disputed purchase on file at the Practice.
func (e *env) openDispute() {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(),
		`WITH lot AS (
		     INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id)
		     VALUES ($1, 'purchase', 1, 2000, 0, 'pi_disputed') RETURNING id
		 )
		 INSERT INTO credit_disputes (stripe_dispute_id, stripe_payment_intent_id, practice_id, lot_id, amount_cents, state, opened_at)
		 SELECT 'dp_open', 'pi_disputed', $1, id, 2000, 'open', now() FROM lot`, e.Practice.ID,
	); err != nil {
		e.T.Fatalf("seed dispute: %v", err)
	}
}

// #4320: with Credits on hand, neither a solo start nor an approval opens an
// Engagement while a dispute is open, and a Doula may still ask.
func TestRequestHandler_AnOpenDisputeRefusesAStart(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	e.openDispute()

	e.refusedUnchanged(e.askURL(e.Client.ID), http.StatusConflict, apierr.CodeCreditDisputeOpen,
		reqtest.JSON(birthAsk), reqtest.Header("Idempotency-Key", "disputed-start"))
	if got := countRows(t, e.DB, "engagement_requests", e.Practice.ID); got != 0 {
		t.Fatalf("engagement_requests = %d, want 0", got)
	}
}

func TestApproveHandler_AnOpenDisputeRefusesUntilItCloses(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	requestID := e.pending(e.Colleague(fixture.Doula()))
	e.openDispute()

	e.refusedUnchanged(e.requestURL(requestID, "/approve"), http.StatusConflict, apierr.CodeCreditDisputeOpen)
	if row := readRequest(t, e.DB, requestID); row.state != testStatePending {
		t.Fatalf("state = %q, want pending", row.state)
	}

	if _, err := e.DB.Admin.ExecContext(t.Context(),
		`UPDATE credit_disputes SET state = 'lost', closed_at = now()`); err != nil {
		t.Fatalf("close dispute: %v", err)
	}
	e.approve(requestID)
}
