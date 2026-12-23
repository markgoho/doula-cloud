package superbill_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const clientFullName = "Nadia Haddad"

func newLifecycleEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t, fixture.WithClient(fixture.ClientName(clientFullName)), fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) { client.Mount(g, ir) })))
	e.fillDetails()
	return e
}

func (e *env) erasureURL(clientID string) string {
	return e.PracticeURL("/clients/" + clientID + "/erasure")
}

func (e *env) issuedSuperbill() string {
	e.T.Helper()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	return draft.SuperbillID
}

func TestErasure_BlanksTheFrozenClientColumnsAndTheVoidReasonOfEverySuperbill(t *testing.T) {
	e := newLifecycleEnv(t)
	issued := e.issuedSuperbill()
	voided := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO superbills (practice_id, engagement_id, status, reference, client_given_name, client_family_name, client_date_of_birth,
		     client_address_line1, client_address_line2, client_address_locality, client_address_region, client_address_postal_code,
		     voided_at, void_reason)
		 VALUES ($1, $2, 'voided', 'SB-0099', 'Nadia', 'Haddad', '1991-05-04', '9 Elm St', 'Apt 2', 'Rochester', 'NY', '14607',
		     now(), 'Nadia asked for a different diagnosis') RETURNING id`, e.Practice.ID, e.Engagement.ID)
	draftID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, e.Engagement.ID)
	linesBefore := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT string_agg(service_date::text || procedure_code || charge_cents::text, ',' ORDER BY id) FROM superbill_lines WHERE superbill_id = $1`, issued)

	const printed = `SELECT string_agg(paid_on::text || method::text || amount_cents::text, ',' ORDER BY position) FROM superbill_payments WHERE superbill_id = $1`
	paymentsBefore := testdb.Scalar[string](t, e.DB.Admin, printed, issued)

	reqtest.ExpectStatus(t, http.MethodPost, e.erasureURL(e.Engagement.Client.ID), http.StatusOK, e.SignedIn)

	const frozen = `client_given_name IS NULL AND client_family_name IS NULL AND client_date_of_birth IS NULL
		AND client_address_line1 IS NULL AND client_address_line2 IS NULL AND client_address_locality IS NULL
		AND client_address_region IS NULL AND client_address_postal_code IS NULL`
	for name, id := range map[string]string{"issued": issued, "voided": voided, "draft": draftID} {
		if !testdb.Scalar[bool](t, e.DB.Admin, `SELECT `+frozen+` FROM superbills WHERE id = $1`, id) {
			t.Errorf("%s Superbill still holds a frozen Client column after Erasure", name)
		}
	}
	if reason := testdb.Scalar[*string](t, e.DB.Admin, `SELECT void_reason FROM superbills WHERE id = $1`, voided); reason != nil {
		t.Errorf("void reason = %q, want NULL", *reason)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text || reference FROM superbills WHERE id = $1`, voided); got != "voidedSB-0099" {
		t.Errorf("voided Superbill status and reference = %q, want them kept", got)
	}
	linesAfter := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT string_agg(service_date::text || procedure_code || charge_cents::text, ',' ORDER BY id) FROM superbill_lines WHERE superbill_id = $1`, issued)
	if linesAfter == "" || linesAfter != linesBefore {
		t.Errorf("lines = %q, want the dates, codes and amounts kept as %q", linesAfter, linesBefore)
	}
	if after := testdb.Scalar[string](t, e.DB.Admin, printed, issued); after == "" || after != paymentsBefore {
		t.Errorf("Payments = %q, want the days, methods and amounts kept as %q", after, paymentsBefore)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT staff_name || staff_npi FROM superbill_lines WHERE superbill_id = $1`, issued); !strings.Contains(got, npi) {
		t.Errorf("line provider = %q, want the doula's frozen name and NPI kept", got)
	}

	var scope struct {
		Superbills int `json:"superbills"`
	}
	diff := testdb.Scalar[[]byte](t, e.DB.Admin,
		`SELECT diff FROM activity WHERE subject_kind = 'client' AND subject_id = $1 AND action = 'erased'`, e.Engagement.Client.ID)
	if err := json.Unmarshal(diff, &scope); err != nil {
		t.Fatalf("decode erasure scope: %v", err)
	}
	if scope.Superbills != 2 {
		t.Errorf("erasure scope superbills = %d, want 2 (issued and voided; a draft holds nothing)", scope.Superbills)
	}

	reqtest.ExpectStatus(t, http.MethodGet, e.pdfURL(issued), http.StatusGone, e.SignedIn)
}

func TestMerge_MovesTheSuperbillWithItsEngagementAndLeavesThePDFTextUnchanged(t *testing.T) {
	e := newLifecycleEnv(t)
	survivorID, survivorEngagementID := testdb.SeedEngagementInStatus(t, e.DB, e.Practice.ID, clientFullName, "first@example.com", "active")
	e.Exec(`UPDATE clients SET created_at = '2024-01-01T00:00:00Z' WHERE id = $1`, survivorID)
	absorbedID := e.Engagement.Client.ID
	e.Exec(`UPDATE clients SET created_at = '2025-01-01T00:00:00Z' WHERE id = $1`, absorbedID)

	issued := e.issuedSuperbill()
	before := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(issued), e.SignedIn).Body

	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+absorbedID+"/merge"), http.StatusOK, e.SignedIn,
		reqtest.JSON(client.MergeRequest{GivenName: clientFullName, Email: "first@example.com", OtherClientID: survivorID}))

	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT e.client_id FROM superbills s JOIN engagements e ON e.id = s.engagement_id WHERE s.id = $1`, issued); got != survivorID {
		t.Fatalf("Superbill's Client = %q, want the survivor %q", got, survivorID)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT engagement_id FROM superbills WHERE id = $1`, issued); got != e.Engagement.ID {
		t.Fatalf("Superbill's Engagement = %q, want it unchanged %q (not the survivor's own %q)", got, e.Engagement.ID, survivorEngagementID)
	}
	after := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(issued), e.SignedIn).Body
	if !strings.Contains(pdftext.Text(after), " | Cash | $100.00") || pdftext.Text(before) != pdftext.Text(after) {
		t.Fatalf("PDF text changed by the merge:\n%s\n---\n%s", pdftext.Text(before), pdftext.Text(after))
	}
}
