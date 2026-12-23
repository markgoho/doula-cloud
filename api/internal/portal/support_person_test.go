package portal_test

import (
	"encoding/json/jsontext"
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	birthPlanField = "birthPlan"
	contractField  = "contract"
)

// TestDetailHandler_SendsASupportPersonNoMoneyAndNoContract compares the two
// readers of one Engagement that has everything on it (ADR-0083). The list of
// what differs is whole: a field added to Detail tomorrow is the same for
// both until somebody writes it here.
func TestDetailHandler_SendsASupportPersonNoMoneyAndNoContract(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.DueDate("2027-06-15"), fixture.Status("active")))
	fixture.Engagement(t, e.DB, e.Practice, fixture.ForClient(e.Engagement.Client))
	contractID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at) VALUES ($1, 'sent', 'x', 100, now()) RETURNING id`, e.Engagement.ID)
	e.Exec(`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, billing_mode)
		VALUES ($1, $2, 'open', 100, 'usd', 'INV-1', now(), 'stripe')`, e.Practice.ID, contractID)
	e.Exec(`INSERT INTO plan_instances (engagement_id, plan_type, fields, answers, changed_at, client_acknowledged_at) VALUES ($1, 'birth_plan', '[]', '{}', now(), now())`, e.Engagement.ID)
	e.Exec(`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'hello')`, e.Engagement.ID, e.Engagement.Client.ID)

	as := func(sees bool) (portal.Detail, map[string]jsontext.Value) {
		t.Helper()
		e.Exec(`DELETE FROM support_people`)
		support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", sees))
		return reqtest.Expect[portal.Detail](t, http.MethodGet, e.engagementURL(""), http.StatusOK, support),
			reqtest.Expect[map[string]jsontext.Value](t, http.MethodGet, e.engagementURL(""), http.StatusOK, support)
	}
	clients := e.detailFields()
	differs := func(theirs map[string]jsontext.Value) []string {
		var out []string
		for field := range theirs {
			if string(theirs[field]) != string(clients[field]) {
				out = append(out, field)
			}
		}
		for field := range clients {
			if _, ok := theirs[field]; !ok {
				out = append(out, field)
			}
		}
		slices.Sort(out)
		return out
	}

	withMessages, fields := as(true)
	id := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM support_people`)
	if got, want := differs(fields), []string{birthPlanField, contractField, "isOneOfSeveral", "onlyOpenInvoiceId", "openInvoiceCount", "supportAccess", "totalToPayCents"}; !slices.Equal(got, want) {
		t.Errorf("differs in %v, want %v", got, want)
	}
	if withMessages.TotalToPayCents != 0 || withMessages.OpenInvoiceCount != 0 || withMessages.Contract != nil || withMessages.PaidBy != "" || withMessages.LastMessage == nil {
		t.Errorf("detail = %+v", withMessages)
	}
	if withMessages.SupportAccess == nil || *withMessages.SupportAccess != (portal.SupportAccess{ID: id, Name: "Alex Rivera", SeesMessages: true}) {
		t.Errorf("supportAccess = %+v", withMessages.SupportAccess)
	}

	careOnly, _ := as(false)
	if careOnly.LastMessage != nil || careOnly.BirthPlan == nil || careOnly.SupportAccess.SeesMessages {
		t.Errorf("without Messages, detail = %+v", careOnly)
	}
	if clients["supportAccess"] != nil {
		t.Error("the Client is told they are a Support Person")
	}
}
