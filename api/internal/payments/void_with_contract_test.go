package payments_test

import (
	"errors"
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestVoidWithContract_FollowsTheInvoicesOwnVoid proves (#4433) an Invoice
// named with a Contract's void is voided, or refused, by the rule its own
// Void has, and a refusal leaves the Contract signed too.
func TestVoidWithContract_FollowsTheInvoicesOwnVoid(t *testing.T) {
	const pi = "pi_with_contract"
	for _, tc := range []struct {
		name     string
		setup    func(e *env, invoiceID string)
		want     int
		wantCode apierr.Code
		leaves   string
	}{
		{"still open", func(*env, string) {}, http.StatusOK, "", invoiceStatusVoid},
		{"voided already", func(e *env, id string) { e.expect(http.MethodPost, invoiceActionPath(id, "void"), http.StatusOK) }, http.StatusConflict, apierr.CodeInvoicesChanged, invoiceStatusVoid},
		{"marked on its way", func(e *env, id string) { markProcessing(e.T, e.DB, id) }, http.StatusConflict, apierr.CodeInvoicesChanged, invoiceStatusOpen},
		{"on its way at Stripe", func(e *env, _ string) { e.setPaymentIntentStatus(pi, "processing") }, http.StatusConflict, apierr.CodeInvoicesChanged, invoiceStatusOpen},
		{"Stripe out of reach", func(e *env, _ string) { e.Stripe.RetrievePaymentIntentErr = errors.New("stripe down") }, http.StatusBadGateway, "", invoiceStatusOpen},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			engagementID, invoiceID := e.cardInvoiceIn(pi, "acct_with_contract")
			tc.setup(e, invoiceID)
			before := e.activityCount("invoice_voided", engagementID)

			e.voidContract(engagementID, invoiceID, tc.want, tc.wantCode)

			if got := invoiceStatusFor(t, e.DB, invoiceID); got != tc.leaves {
				t.Errorf("Invoice = %q, want %q", got, tc.leaves)
			}
			voided := 0
			if tc.want == http.StatusOK {
				voided = 1
			}
			if got := e.activityCount("invoice_voided", engagementID) - before; got != voided {
				t.Errorf("new invoice_voided entries = %d, want %d", got, voided)
			}
			if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM contracts WHERE engagement_id = $1 AND status = 'voided'`, engagementID); got != voided {
				t.Errorf("voided Contracts = %d, want %d", got, voided)
			}
		})
	}
}

// TestVoidWithContract_RefusesAnotherContractsInvoice proves an Invoice is
// voided only with the Contract it bills.
func TestVoidWithContract_RefusesAnotherContractsInvoice(t *testing.T) {
	e := newEnv(t)
	engagementID, _ := e.byHandInvoice()
	_, others := e.byHandInvoice()

	if out := e.voidContract(engagementID, others, http.StatusBadRequest, ""); out.Message != contracts.MsgInvoiceNotOnContract {
		t.Errorf("message = %q, want %q", out.Message, contracts.MsgInvoiceNotOnContract)
	}
	if got := invoiceStatusFor(t, e.DB, others); got != invoiceStatusOpen {
		t.Errorf("the other Contract's Invoice = %q, want %q", got, invoiceStatusOpen)
	}
}

func (e *env) voidContract(engagementID, invoiceID string, want int, code apierr.Code) apierr.APIError {
	e.T.Helper()
	out := e.postRefused("/engagements/"+engagementID+"/contract/void", want, reqtest.JSON(contracts.VoidContractRequest{InvoiceIDs: []string{invoiceID}}))
	if code != "" && out.Code != code {
		e.T.Errorf("code = %q, want %q", out.Code, code)
	}
	if want == http.StatusBadGateway && out.Message != payments.MsgCardPaymentUnreachable {
		e.T.Errorf("message = %q, want %q", out.Message, payments.MsgCardPaymentUnreachable)
	}
	return out
}
