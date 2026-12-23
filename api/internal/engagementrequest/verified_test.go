package engagementrequest_test

import (
	"errors"
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// #4319: a Practice's first Engagement needs its approver's address
// verified, read from Identity Platform.

// refusedUnchanged presses a route that must refuse, and requires status
// and code with no Engagement made and no Credit spent.
func (e *env) refusedUnchanged(url string, status int, code apierr.Code, opts ...reqtest.Option) {
	e.T.Helper()
	ledger := creditLedgerCount(e.T, e.DB, e.Practice.ID)
	resp := reqtest.Post(e.T, url, append([]reqtest.Option{e.SignedIn}, opts...)...)
	defer resp.Body.Close()
	reqtest.RequireStatus(e.T, resp, status)
	if got := apierrtest.Decode(e.T, resp).Code; got != code {
		e.T.Fatalf("code = %q, want %q", got, code)
	}
	if got := countRows(e.T, e.DB, "engagements", e.Practice.ID); got != 0 {
		e.T.Fatalf("engagements = %d, want 0", got)
	}
	if got := creditLedgerCount(e.T, e.DB, e.Practice.ID); got != ledger {
		e.T.Fatalf("credit_ledger rows = %d, want %d", got, ledger)
	}
}

func TestRequestHandler_UnverifiedFirstStartIsRefusedThenPassesOnceVerified(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	e.accounts.unverified = true
	key := reqtest.Header("Idempotency-Key", "first-start")

	e.refusedUnchanged(e.askURL(e.Client.ID), http.StatusConflict, apierr.CodeEmailNotVerified, reqtest.JSON(birthAsk), key)
	if got := countRows(t, e.DB, "engagement_requests", e.Practice.ID); got != 0 {
		t.Fatalf("engagement_requests = %d, want 0", got)
	}

	e.accounts.unverified = false
	out := reqtest.Post(t, e.askURL(e.Client.ID), e.SignedIn, reqtest.JSON(birthAsk), key)
	defer out.Body.Close()
	reqtest.RequireStatus(t, out, http.StatusCreated)
}

func TestApproveHandler_UnverifiedFirstApprovalIsRefusedThenPassesOnceVerified(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	requestID := e.pending(e.Colleague(fixture.Doula()))
	e.accounts.unverified = true

	e.refusedUnchanged(e.requestURL(requestID, "/approve"), http.StatusConflict, apierr.CodeEmailNotVerified)
	if row := readRequest(t, e.DB, requestID); row.state != testStatePending {
		t.Fatalf("state = %q, want pending", row.state)
	}

	e.accounts.unverified = false
	e.approve(requestID)
}

func TestApproveHandler_AnUnreadableAccountRefusesTheFirstApproval(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	requestID := e.pending(e.Colleague(fixture.Doula()))
	e.accounts.err = errors.New("identity platform unreachable")

	e.refusedUnchanged(e.requestURL(requestID, "/approve"), http.StatusServiceUnavailable, apierr.CodeInternal)
	other := fixture.Client(t, e.DB, e.Practice)
	e.refusedUnchanged(e.askURL(other.ID), http.StatusServiceUnavailable, apierr.CodeInternal,
		reqtest.JSON(birthAsk))
}

func TestRequestHandler_APracticeThatHasStartedWorkIsNotAskedAboutItsAddress(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), funded)
	e.ask(birthAsk)
	e.accounts.unverified = true
	e.accounts.err = errors.New("identity platform unreachable")

	second := fixture.Client(t, e.DB, e.Practice)
	reqtest.ExpectStatus(t, http.MethodPost, e.askURL(second.ID), http.StatusCreated, e.SignedIn, reqtest.JSON(birthAsk))
}

func TestRequestHandler_AnUnverifiedDoulaMayStillAsk(t *testing.T) {
	e := newEnv(t)
	e.accounts.unverified = true

	if out := e.ask(birthAsk); out.State != testStatePending {
		t.Fatalf("state = %q, want pending", out.State)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM engagements`); got != 0 {
		t.Fatalf("engagements = %d, want 0", got)
	}
}
