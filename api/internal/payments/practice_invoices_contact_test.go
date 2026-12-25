package payments_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
)

const (
	owingPhone = "585 555 0142"
	owingEmail = "owing@example.com"
)

// TestPracticeInvoices_TheClientsContactIsForAnOwnerOrAdmin proves (#4729)
// that both reads send the Client's phone and email to an Owner or an Admin
// and to nobody else, a contractor who is also an Admin included.
func TestPracticeInvoices_TheClientsContactIsForAnOwnerOrAdmin(t *testing.T) {
	for name, c := range map[string]struct {
		who    []fixture.StaffOption
		status int
		sent   bool
	}{
		"owner":            {[]fixture.StaffOption{fixture.Owner()}, http.StatusOK, true},
		"admin":            {[]fixture.StaffOption{fixture.Admin()}, http.StatusOK, true},
		"contracted admin": {[]fixture.StaffOption{fixture.Admin(), fixture.Contractor()}, http.StatusOK, true},
		"employed":         {[]fixture.StaffOption{fixture.Doula()}, http.StatusOK, false},
		"contracted":       {[]fixture.StaffOption{fixture.Doula(), fixture.Contractor()}, http.StatusForbidden, false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(c.who...))
			engagementID, _ := e.invoiceOn("INV-0001", "open", 45000, -3)
			e.Exec(`UPDATE clients SET phone = $2, email = $3 WHERE id = (SELECT client_id FROM engagements WHERE id = $1)`, engagementID, owingPhone, owingEmail)

			for what, raw := range map[string][]byte{
				"by address": reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL("/invoices"), c.status, e.SignedIn),
				"by body":    reqtest.ExpectBody(t, http.MethodPost, e.PracticeURL("/invoices/list"), c.status, e.SignedIn, reqtest.JSON(payments.PracticeInvoicesListRequest{})),
			} {
				body := string(raw)
				if hasPhone, hasEmail := strings.Contains(body, owingPhone), strings.Contains(body, owingEmail); hasPhone != c.sent || hasEmail != c.sent {
					t.Errorf("%s sends the phone %t and the email %t, want %t", what, hasPhone, hasEmail, c.sent)
				}
			}
		})
	}
}

func TestPracticeInvoices_AClientWithNoContactSendsNone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	engagementID, invoiceID := e.invoiceOn("INV-0001", "open", 45000, -3)
	e.Exec(`UPDATE clients SET phone = NULL, email = NULL WHERE id = (SELECT client_id FROM engagements WHERE id = $1)`, engagementID)

	row := rowOf(t, e.searchInvoices(payments.PracticeInvoicesListRequest{}).Items, invoiceID)

	if row.ClientPhone != "" || row.ClientEmail != "" {
		t.Fatalf("row = %+v, want no phone and no email", row)
	}
}
