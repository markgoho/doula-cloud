package contracts_test

import (
	"crypto/rand"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *raceEnv) raises(path string, body any) act {
	return e.act(http.MethodPost, e.contractURL(path), e.as, reqtest.Header("Idempotency-Key", rand.Text()), reqtest.JSON(body))
}

func (e *raceEnv) raisesOne() act {
	return e.raises("/invoices", payments.CreateInvoiceRequest{AmountCents: new(int64(5000)), BillingMode: new(string(payments.BillingModeByHand))})
}

func (e *raceEnv) raisesASchedule() act {
	part := func(day string) payments.PaymentSchedulePart {
		return payments.PaymentSchedulePart{AmountCents: 5000, DueOn: &day}
	}
	return e.raises("/payment-schedule", payments.PaymentScheduleRequest{
		Parts:       []payments.PaymentSchedulePart{part("2099-01-05"), part("2099-02-20")},
		BillingMode: new(string(payments.BillingModeByHand)),
	})
}

func (e *raceEnv) requireRaised(want int) {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM invoices WHERE status = 'open'`); n != want {
		e.T.Errorf("open Invoices = %d, want %d", n, want)
	}
	e.requireActivity("invoice_raised", want)
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM invoice_notice_outbox`); n != min(want, 1) {
		e.T.Errorf("mails queued = %d, want %d", n, min(want, 1))
	}
	if calls := e.stripe.CallLog(); len(calls) != 0 {
		e.T.Errorf("Stripe calls = %+v, want none", calls)
	}
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM practices WHERE id = $1 AND billing_mode IS NOT NULL`, e.Practice.ID); n != min(want, 1) {
		e.T.Errorf("Practices with a billing mode = %d, want %d", n, min(want, 1))
	}
}

func eachRaise(t *testing.T, body func(t *testing.T, e *raceEnv, raise func() act, invoices int)) {
	t.Helper()
	for _, tc := range []struct {
		name     string
		raise    func(e *raceEnv) act
		invoices int
	}{
		{"one Invoice", (*raceEnv).raisesOne, 1},
		{"a payment schedule", (*raceEnv).raisesASchedule, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			e.seedSignedWithValues()
			body(t, e, func() act { return tc.raise(e) }, tc.invoices)
		})
	}
}

func TestRaise_AfterAVoidThatHasBegun(t *testing.T) {
	eachRaise(t, func(t *testing.T, e *raceEnv, raise func() act, _ int) {
		got := e.race(holdContract, e.voids(e.SignedIn), raise())

		requireWon(t, got[0], http.StatusOK)
		requireRefused(t, got[1], raise())
		if want := "This Contract is voided, so you can't create an Invoice for it."; !strings.Contains(string(got[1].body), want) {
			t.Errorf("raise = %s, want %q", got[1], want)
		}
		e.requireStatus(statusVoided)
		e.requireRaised(0)
	})
}

func TestRaise_ThenAVoid(t *testing.T) {
	eachRaise(t, func(t *testing.T, e *raceEnv, raise func() act, invoices int) {
		got := e.race(holdContract, raise(), e.voids(e.SignedIn))

		requireWon(t, got[0], http.StatusCreated)
		if got[1].status != http.StatusOK {
			t.Errorf("void = %s, want 200", got[1])
		}
		e.requireStatus(statusVoided)
		e.requireRaised(invoices)
	})
}

func TestRaise_AgainstAnErasure(t *testing.T) {
	erased := func(e *raceEnv) int {
		return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM clients WHERE id = $1 AND erased_at IS NOT NULL`, e.Engagement.Client.ID)
	}
	t.Run("raised first", func(t *testing.T) {
		eachRaise(t, func(t *testing.T, e *raceEnv, raise func() act, invoices int) {
			got := e.race(holdContract, raise(), e.erases())

			requireWon(t, got[0], http.StatusCreated)
			if got[1].status != http.StatusConflict || !strings.Contains(string(got[1].body), "before you erase this Client") {
				t.Errorf("Erasure = %s, want 409 for the unsettled Invoice", got[1])
			}
			if erased(e) != 0 {
				t.Error("a Client who owes an open Invoice was erased")
			}
			e.requireRaised(invoices)
		})
	})
	t.Run("erased first", func(t *testing.T) {
		eachRaise(t, func(t *testing.T, e *raceEnv, raise func() act, _ int) {
			got := e.race(holdContract, e.erases(), raise())

			requireWon(t, got[0], http.StatusOK)
			requireRefused(t, got[1], raise())
			if erased(e) != 1 {
				t.Error("the Client was not erased")
			}
			e.requireRaised(0)
		})
	})
}
