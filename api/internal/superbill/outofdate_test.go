package superbill_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func (e *env) staffList() superbill.ListResponse {
	e.T.Helper()
	return reqtest.Expect[superbill.ListResponse](e.T, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
}

func (e *env) portalList() superbill.PortalList {
	e.T.Helper()
	return reqtest.Expect[superbill.PortalList](e.T, http.MethodGet, e.portalURL(e.Engagement.ID, ""), http.StatusOK, e.AsClient)
}

func (e *env) issuedAfter(t *testing.T) superbill.DraftView {
	t.Helper()
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	return draft
}

func firstPayment(t *testing.T, e *env) string {
	t.Helper()
	return testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM payments ORDER BY created_at LIMIT 1`)
}

func TestOutOfDate_IsFalseWhilePaidCoversIssuedCharges(t *testing.T) {
	e := newPortalEnv(t)
	e.issuedAfter(t)

	if got := e.staffList(); got.OutOfDate || got.IssuedChargesCents != 5000 {
		t.Fatalf("list = %+v, want not out of date with 5000 issued", got)
	}
	if got := e.portalList(); got.OutOfDate {
		t.Fatalf("portal list = %+v, want not out of date", got)
	}
}

func TestOutOfDate_AfterARefundTheListFlagsItAndThePortalRefusesTheDownload(t *testing.T) {
	e := newPortalEnv(t)
	draft := e.issuedAfter(t)
	paid := firstPayment(t, e)
	e.payment(testdb.Scalar[string](t, e.DB.Admin, `SELECT invoice_id FROM payments WHERE id = $1`, paid), "refund", -6000, &paid)

	if got := e.staffList(); !got.OutOfDate || got.AmountPaidCents != 4000 {
		t.Fatalf("list = %+v, want out of date with 4000 paid", got)
	}
	if got := e.portalList(); !got.OutOfDate {
		t.Fatalf("portal list = %+v, want out of date", got)
	}
	body := reqtest.Expect[apierr.APIError](t, http.MethodGet, e.portalURL(e.Engagement.ID, "/"+draft.SuperbillID+"/pdf"), http.StatusConflict, e.AsClient)
	if body.Code != apierr.CodeFailedPrecondition || body.Details[superbill.DetailOutOfDate] == "" {
		t.Fatalf("refusal = %+v, want FAILED_PRECONDITION with the out-of-date detail", body)
	}
	if n := e.activityCount("superbill_downloaded"); n != 0 {
		t.Fatalf("downloaded entries = %d, want none for a refusal", n)
	}
	reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn)
}

func TestOutOfDate_AfterAReversedPaymentIsFlagged(t *testing.T) {
	e := newPortalEnv(t)
	e.issuedAfter(t)
	paid := firstPayment(t, e)
	e.payment(testdb.Scalar[string](t, e.DB.Admin, `SELECT invoice_id FROM payments WHERE id = $1`, paid), "reversal", -10000, &paid)

	if got := e.staffList(); !got.OutOfDate || got.AmountPaidCents != 0 {
		t.Fatalf("list = %+v, want out of date with nothing paid", got)
	}
}

func TestOutOfDate_VoidAndReissueWithinPaidClearsIt(t *testing.T) {
	e := newPortalEnv(t)
	draft := e.issuedAfter(t)
	paid := firstPayment(t, e)
	e.payment(testdb.Scalar[string](t, e.DB.Admin, `SELECT invoice_id FROM payments WHERE id = $1`, paid), "refund", -6000, &paid)
	if !e.staffList().OutOfDate {
		t.Fatal("want out of date before the void")
	}

	e.void(draft.SuperbillID, "Refunded")
	if got := e.staffList(); got.OutOfDate {
		t.Fatalf("list = %+v, want a voided Superbill to claim nothing", got)
	}

	next := e.startDraft()
	line := goodLine()
	line.VisitID = next.Lines[0].VisitID
	line.StaffID = next.Lines[0].StaffID
	line.ChargeCents = 4000
	minutes := 70
	line.Minutes = &minutes
	e.replace(next.SuperbillID, line)
	reqtest.Expect[superbill.DraftView](t, http.MethodPost, e.issueURL(next.SuperbillID), http.StatusOK, e.SignedIn, reqtest.Header("Idempotency-Key", againKey))

	if got := e.staffList(); got.OutOfDate || got.IssuedChargesCents != 4000 {
		t.Fatalf("list = %+v, want current again at 4000", got)
	}
	reqtest.ExpectPDF(t, http.MethodGet, e.portalURL(e.Engagement.ID, "/"+next.SuperbillID+"/pdf"), e.AsClient)
}

func TestOutOfDate_NoColumnStoresIt(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	cols := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT COALESCE(string_agg(column_name, ','), '') FROM information_schema.columns
		  WHERE table_name IN ('superbills', 'superbill_lines') AND (column_name ILIKE '%out_of_date%' OR column_name ILIKE '%outofdate%' OR column_name ILIKE '%stale%')`)
	if strings.TrimSpace(cols) != "" {
		t.Fatalf("columns %q store the out-of-date flag; it is derived on read", cols)
	}
}
