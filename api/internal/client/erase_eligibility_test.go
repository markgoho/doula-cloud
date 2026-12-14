package client_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
)

// #691: the eligibility precheck an Owner reads before ever reaching the
// erasure confirmation. It answers the same question EraseHandler's own
// 409 would otherwise be the only way to learn.

// eligibility reads the precheck as the Owner.
func (e *eraseEnv) eligibility() client.EraseEligibility {
	e.T.Helper()
	return reqtest.Expect[client.EraseEligibility](e.T, http.MethodGet, e.erasureURL(), http.StatusOK, e.SignedIn)
}

// TestEraseEligibilityHandler_ClearWithNoInvoices -- a Client with no
// billing history at all is immediately eligible: not erased, and no
// invoice stands in the way.
func TestEraseEligibilityHandler_ClearWithNoInvoices(t *testing.T) {
	e := newEraseEnv(t)

	out := e.eligibility()
	if out.ErasedAt != nil {
		t.Fatalf("erasedAt = %v, want absent for a Client who was never erased", out.ErasedAt)
	}
	if out.UnsettledInvoices == nil || len(out.UnsettledInvoices) != 0 {
		t.Fatalf("unsettledInvoices = %+v, want an empty slice", out.UnsettledInvoices)
	}
	if out.StripeRedactionEligibleAt != nil {
		t.Fatalf("stripeRedactionEligibleAt = %v, want absent for a Client never billed on Stripe", out.StripeRedactionEligibleAt)
	}
}

// TestEraseEligibilityHandler_GivesTheDateStripeCanRedact -- before the act,
// the Owner reads the date the erasure would report: the last of her
// Customers' 90-day floors, here a 30-day-old invoice's, about 60 days away.
func TestEraseEligibilityHandler_GivesTheDateStripeCanRedact(t *testing.T) {
	e := newEraseEnv(t)
	seedInvoicedClient(t, e.DB, e.Practice.ID, e.ClientID, "cus_month_old", "paid", 30*24*time.Hour)

	out := e.eligibility()
	if out.StripeRedactionEligibleAt == nil {
		t.Fatal("stripeRedactionEligibleAt is absent, want the 30-day-old invoice's floor")
	}
	if wait := time.Until(*out.StripeRedactionEligibleAt); wait < 59*24*time.Hour || wait > 61*24*time.Hour {
		t.Fatalf("stripeRedactionEligibleAt is %v away, want about 60 days", wait)
	}
}

// TestEraseEligibilityHandler_NoDateWhenStripeCanRedactNow -- every payment
// record already past Stripe's floor leaves nothing to wait for.
func TestEraseEligibilityHandler_NoDateWhenStripeCanRedactNow(t *testing.T) {
	e := newEraseEnv(t)
	seedInvoicedClient(t, e.DB, e.Practice.ID, e.ClientID, "cus_old", "paid", 200*24*time.Hour)

	if out := e.eligibility(); out.StripeRedactionEligibleAt != nil {
		t.Fatalf("stripeRedactionEligibleAt = %v, want absent once every record is past the floor", out.StripeRedactionEligibleAt)
	}
}

// TestEraseEligibilityHandler_NamesUnsettledInvoicesOnly -- the same
// fact EraseHandler's own 409 checks: draft and open invoices block, a
// paid one does not, and every name shown is one the eventual 409 would
// have named too.
func TestEraseEligibilityHandler_NamesUnsettledInvoicesOnly(t *testing.T) {
	e := newEraseEnv(t)
	seedInvoicedClient(t, e.DB, e.Practice.ID, e.ClientID, "cus_open", "open", time.Hour)
	seedInvoicedClient(t, e.DB, e.Practice.ID, e.ClientID, "cus_paid", "paid", time.Hour)

	out := e.eligibility()
	if len(out.UnsettledInvoices) != 1 {
		t.Fatalf("unsettledInvoices = %+v, want exactly the one open invoice", out.UnsettledInvoices)
	}
	got := out.UnsettledInvoices[0]
	if got.Status != "open" {
		t.Fatalf("status = %q, want %q", got.Status, "open")
	}
	if got.AmountCents != 150000 {
		t.Fatalf("amountCents = %d, want %d", got.AmountCents, 150000)
	}
	if got.Currency != "usd" {
		t.Fatalf("currency = %q, want %q", got.Currency, "usd")
	}
	if got.InvoiceID == "" {
		t.Fatal("invoiceId is blank")
	}
	var wantEngagement string
	if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM engagements WHERE client_id = $1`, e.ClientID).Scan(&wantEngagement); err != nil {
		t.Fatalf("read engagement: %v", err)
	}
	if got.EngagementID != wantEngagement {
		t.Fatalf("engagementId = %q, want %q", got.EngagementID, wantEngagement)
	}

	// The same fact, confirmed against the actual 409: attempting the
	// erasure now refuses on exactly the invoice the precheck named.
	postResp := reqtest.Post(t, e.erasureURL(), e.SignedIn)
	defer postResp.Body.Close()
	reqtest.RequireStatus(t, postResp, http.StatusConflict)
	if code := apierrtest.Decode(t, postResp).Code; code != apierr.CodeFailedPrecondition {
		t.Fatalf("erasure code = %q, want %q", code, apierr.CodeFailedPrecondition)
	}
}

// seedByHandUnsettledInvoice leaves the Client one open Invoice recorded off
// Stripe: no stripe_payment_intent_id, named by its own INV- reference.
func (e *eraseEnv) seedByHandUnsettledInvoice(reference string) {
	e.T.Helper()
	seedInvoicedClient(e.T, e.DB, e.Practice.ID, e.ClientID, "cus_byhand", openInvoiceStatus, time.Hour)
	if _, err := e.DB.Admin.ExecContext(e.T.Context(),
		`UPDATE invoices SET stripe_payment_intent_id = NULL, reference = $1 WHERE practice_id = $2`, reference, e.Practice.ID,
	); err != nil {
		e.T.Fatalf("make the invoice by-hand: %v", err)
	}
}

// TestEraseEligibilityHandler_NamesAnInvoiceRecordedOffStripe -- an unsettled
// Invoice with no Stripe id is still named, not a 500.
func TestEraseEligibilityHandler_NamesAnInvoiceRecordedOffStripe(t *testing.T) {
	e := newEraseEnv(t)
	e.seedByHandUnsettledInvoice("INV-0007")

	out := e.eligibility()
	if len(out.UnsettledInvoices) != 1 {
		t.Fatalf("unsettledInvoices = %+v, want the one by-hand invoice", out.UnsettledInvoices)
	}
	if got := out.UnsettledInvoices[0]; got.Status != openInvoiceStatus || got.AmountCents != 150000 {
		t.Fatalf("invoice = %+v, want open at 150000", got)
	}
}

// TestEraseHandler_RefusalNamesAnInvoiceRecordedOffStripeByItsNumber -- the
// 409 names the Invoice by the number the Invoices list shows.
func TestEraseHandler_RefusalNamesAnInvoiceRecordedOffStripeByItsNumber(t *testing.T) {
	e := newEraseEnv(t)
	e.seedByHandUnsettledInvoice("INV-0007")

	resp := reqtest.Post(t, e.erasureURL(), e.SignedIn)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusConflict)
	if msg := apierrtest.Decode(t, resp).Message; !strings.Contains(msg, "INV-0007") {
		t.Fatalf("message = %q, want it to name INV-0007", msg)
	}
}

// TestEraseEligibilityHandler_AlreadyErased -- once erased, the precheck
// says so and stops naming invoices; the act cannot run again regardless.
func TestEraseEligibilityHandler_AlreadyErased(t *testing.T) {
	e := newEraseEnv(t)
	e.erase()

	out := e.eligibility()
	if out.ErasedAt == nil {
		t.Fatal("erasedAt is absent for a Client who was already erased")
	}
	if len(out.UnsettledInvoices) != 0 {
		t.Fatalf("unsettledInvoices = %+v, want none once erasedAt is set", out.UnsettledInvoices)
	}
}
