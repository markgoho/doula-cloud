package payments_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
)

// A refusal of a named amount says what is left to bill on the Contract, so
// a contractor names none (#4389).
func TestPostInvoiceHandler_ContractorNamesNoAmount(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()))
	engagementID, _ := e.signedContract(fixture.WithDoula(e.Staff))
	byHand, tooMuch := string(payments.BillingModeByHand), int64(1_000_000_00)

	e.refuseRaise(engagementID, http.StatusForbidden,
		reqtest.JSON(payments.CreateInvoiceRequest{BillingMode: &byHand, AmountCents: &tooMuch}))
}
