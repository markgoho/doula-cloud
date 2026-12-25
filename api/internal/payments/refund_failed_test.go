package payments_test

import (
	"cmp"
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	stripeEventTypeRefundFailed  = "refund.failed"
	stripeEventTypeRefundUpdated = "refund.updated"
	statusFailed                 = "failed"
)

// cardPayment is a connected Practice's card Payment of 15000 cents, for a
// test that both asks the routes and hears from Stripe.
func (e *env) cardPayment(pi string) refundWebhookFixture {
	e.T.Helper()
	engagementID, invoiceID, paymentID := e.seedCardPayment(pi)
	return refundWebhookFixture{db: e.DB, accountID: e.AccountID, engagementID: engagementID, invoiceID: invoiceID, paymentID: paymentID, pi: pi}
}

func failureCount(t *testing.T, db *testdb.DB, invoiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM payments WHERE invoice_id = $1 AND kind = 'refund_failed'`, invoiceID)
}

// #1410: a Refund DoulaCloud issued fails days later. Every read of what went
// back to the Client drops it, the money is left to refund again, and asking
// again reaches Stripe as a new Refund rather than as a repeat of the failed
// one.
func TestRefundFailed_TheMoneyIsThePracticesAgain(t *testing.T) {
	e := newEnv(t, connected())
	f := e.cardPayment("pi_fails_later")
	e.refund(f.invoiceID, f.paymentID, payments.RefundPaymentRequest{AmountCents: 15000})
	refundID := payments.FakeRefundID(e.Stripe.CreateRefundCalls[0].IdempotencyKey)

	deliver(t, f, refundEvent(t, stripeEventTypeRefundFailed, "evt_failed", f.accountID, refundID, f.pi, statusFailed, 15000))
	deliver(t, f, refundEvent(t, stripeEventTypeRefundUpdated, "evt_updated", f.accountID, refundID, f.pi, statusFailed, 15000))

	if got := failureCount(t, e.DB, f.invoiceID); got != 1 {
		t.Fatalf("failures = %d, want one for the two events", got)
	}
	if standing, refunded := e.readStanding(f.paymentID); standing != paymentstanding.Live || refunded != 0 {
		t.Fatalf("standing = %s with %d returned, want live with none", standing, refunded)
	}
	row := e.invoiceRow(f.engagementID, f.invoiceID)
	if row.Status != invoiceStatusPaid || row.RefundedCents != 0 || row.RefundableCents != 15000 {
		t.Fatalf("Invoice = %+v, want paid with nothing returned and 15000 left", row)
	}
	book := reqtest.Expect[payments.PracticeInvoicesResponse](t, http.MethodGet, e.PracticeURL(practiceInvoicesPath()), http.StatusOK, e.SignedIn)
	if book.RefundedCents != 0 || book.Items[0].RefundedCents != 0 {
		t.Fatalf("the Practice's book = %d returned, %d on the Invoice, want none", book.RefundedCents, book.Items[0].RefundedCents)
	}

	e.refund(f.invoiceID, f.paymentID, payments.RefundPaymentRequest{AmountCents: 15000})
	if calls := e.Stripe.CreateRefundCalls; len(calls) != 2 || calls[0].IdempotencyKey == calls[1].IdempotencyKey {
		t.Fatalf("Stripe refund calls = %+v, want the second under a key of its own", calls)
	}
	if standing, refunded := e.readStanding(f.paymentID); standing != fullyRefunded || refunded != 15000 {
		t.Fatalf("standing = %s with %d returned, want fully refunded", standing, refunded)
	}
}

// Activity answers who recorded the failure and when, and pairs it with its
// Refund.
func TestRefundFailed_IsInActivityAsDoulaClouds(t *testing.T) {
	e := newEnv(t, connected())
	f := e.cardPayment("pi_fails_activity")
	refund := e.refund(f.invoiceID, f.paymentID, payments.RefundPaymentRequest{AmountCents: 4000})

	deliver(t, f, refundEvent(t, stripeEventTypeRefundUpdated, "evt_canceled", f.accountID, payments.FakeRefundID(e.Stripe.CreateRefundCalls[0].IdempotencyKey), f.pi, statusCanceled, 4000))

	got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT concat_ws(' ', actor_kind, diff->>'amountCents', diff->>'refundId', diff->>'invoiceId') FROM activity WHERE action = $1 AND subject_id = $2`,
		string(activity.ActionPaymentRefundFailed), f.engagementID)
	if want := "system 4000 " + refund.ID + " " + f.invoiceID; got != want {
		t.Fatalf("activity = %q, want %q", got, want)
	}
}

// Stripe promises no order. A failure heard first records the Refund and its
// failure, and the refund.created that follows changes nothing.
func TestRefundFailed_HeardBeforeItsOwnRefundCreated(t *testing.T) {
	e := newEnv(t, connected())
	f := e.cardPayment("pi_out_of_order")

	deliver(t, f, refundEvent(t, stripeEventTypeRefundFailed, "evt_first", f.accountID, "re_out_of_order", f.pi, statusFailed, 3000))
	deliver(t, f, refundEvent(t, stripeEventTypeRefundCreated, "evt_second", f.accountID, "re_out_of_order", f.pi, statusSucceeded, 3000))

	if refunds, failures := len(refundRowsFor(t, e.DB, f.invoiceID)), failureCount(t, e.DB, f.invoiceID); refunds != 1 || failures != 1 {
		t.Fatalf("rows = %d refunds and %d failures, want one of each", refunds, failures)
	}
	requireStamps(t, "the Invoice", e.invoiceRow(f.engagementID, f.invoiceID).InvoiceStamps, []string{stampRefundFailed}, "")
}

func TestRefundFailed_EventsThatRecordNoFailure(t *testing.T) {
	for name, tc := range map[string]struct {
		eventType, refundID, status, pi string
		amount                          int64
	}{
		"a Refund that went through":        {stripeEventTypeRefundUpdated, "re_kept", statusSucceeded, "", 1000},
		"a Refund still on its way":         {stripeEventTypeRefundUpdated, "re_kept", "pending", "", 1000},
		"a payment DoulaCloud did not take": {stripeEventTypeRefundFailed, "re_elsewhere", statusFailed, "pi_elsewhere", 1000},
		"more than the Payment":             {stripeEventTypeRefundFailed, "re_too_much", statusFailed, "", 50001},
	} {
		t.Run(name, func(t *testing.T) {
			f := newRefundWebhookFixture(t, "no_failure")
			deliver(t, f, refundPayload(t, "evt_kept", f.accountID, "re_kept", f.pi, statusSucceeded, 1000))

			deliver(t, f, refundEvent(t, tc.eventType, "evt_other", f.accountID, tc.refundID, cmp.Or(tc.pi, f.pi), tc.status, tc.amount))

			if refunds, failures := len(refundRowsFor(t, f.db, f.invoiceID)), failureCount(t, f.db, f.invoiceID); refunds != 1 || failures != 0 {
				t.Fatalf("rows = %d refunds and %d failures, want the one Refund", refunds, failures)
			}
		})
	}
}

// The Invoice says a Refund failed until another is made after it, and keeps
// the stamp of a Refund that went through.
func TestInvoiceStamps_ARefundThatFailed(t *testing.T) {
	e := newEnv(t, connected())
	f := e.cardPayment("pi_stamp_failed")
	fromDashboard := func(id string) {
		deliver(t, f, refundPayload(t, "evt_made_"+id, f.accountID, id, f.pi, statusSucceeded, 2000))
	}
	fromDashboard("re_kept")
	fromDashboard("re_lost")

	deliver(t, f, refundEvent(t, stripeEventTypeRefundFailed, "evt_lost", f.accountID, "re_lost", f.pi, statusFailed, 2000))
	requireStamps(t, "one kept, one failed", e.invoiceRow(f.engagementID, f.invoiceID).InvoiceStamps, []string{stampRefund, stampRefundFailed}, "")

	fromDashboard("re_again")
	requireStamps(t, "made again", e.invoiceRow(f.engagementID, f.invoiceID).InvoiceStamps, []string{stampRefund, stampRefund}, "")
}

// #4703: a closed card refuses every Refund, so what it refused is returned
// some other way, and Stripe is not asked again.
func TestRefundFailed_WhatTheCardRefusedIsReturnedAnotherWay(t *testing.T) {
	e := newEnv(t, connected())
	f := e.cardPayment("pi_closed_card")
	byCheck := func(cents int64) payments.RefundPaymentRequest {
		return payments.RefundPaymentRequest{AmountCents: cents, Method: payments.PaymentMethodCheck}
	}
	e.refund(f.invoiceID, f.paymentID, payments.RefundPaymentRequest{AmountCents: 6000})
	if row := e.invoiceRow(f.engagementID, f.invoiceID); row.RefundableByHandCents != 0 {
		t.Fatalf("by hand before a failure = %d, want 0", row.RefundableByHandCents)
	}
	deliver(t, f, refundEvent(t, stripeEventTypeRefundFailed, "evt_closed", f.accountID, payments.FakeRefundID(e.Stripe.CreateRefundCalls[0].IdempotencyKey), f.pi, statusFailed, 6000))
	if row := e.invoiceRow(f.engagementID, f.invoiceID); row.RefundableByHandCents != 6000 || row.RefundableCents != 15000 {
		t.Fatalf("Invoice = %+v, want 6000 by hand of 15000", row)
	}

	e.refuseRefund(f.invoiceID, f.paymentID, byCheck(6001), http.StatusConflict, payments.MsgRefundExceedsFailed)
	e.expect(http.MethodPost, refundPath(f.invoiceID, f.paymentID), http.StatusBadRequest, reqtest.JSON(payments.RefundPaymentRequest{AmountCents: 10, Method: "barter"}))

	view := e.refund(f.invoiceID, f.paymentID, byCheck(4000))
	if view.Method != payments.PaymentMethodCheck || len(e.Stripe.CreateRefundCalls) != 1 {
		t.Fatalf("refund = %+v after %d Stripe calls, want a check and the one call before", view, len(e.Stripe.CreateRefundCalls))
	}
	row := e.invoiceRow(f.engagementID, f.invoiceID)
	if row.RefundedCents != 4000 || row.RefundableCents != 11000 || row.RefundableByHandCents != 2000 {
		t.Fatalf("Invoice = %+v, want 4000 back, 11000 left, 2000 of it by hand", row)
	}
	got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT concat_ws(' ', actor_kind, diff->>'method', diff->>'amountCents') FROM activity WHERE action = $1 AND diff->>'refundId' = $2`,
		string(activity.ActionPaymentRefunded), view.ID)
	if got != "staff check -4000" {
		t.Fatalf("activity = %q, want who, how and how much", got)
	}

	// The rest goes to a card again, and what is left by hand never exceeds what is left at all.
	e.refund(f.invoiceID, f.paymentID, payments.RefundPaymentRequest{AmountCents: 10000})
	if row := e.invoiceRow(f.engagementID, f.invoiceID); row.RefundableCents != 1000 || row.RefundableByHandCents != 1000 {
		t.Fatalf("Invoice = %+v, want 1000 left, by hand or to the card", row)
	}
}
