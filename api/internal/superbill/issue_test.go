package superbill_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const (
	issueKey  = "11111111-1111-4111-8111-111111111111"
	otherKey  = "22222222-2222-4222-8222-222222222222"
	npi       = "1234567893"
	certified = "CD(DONA), DONA International"
)

func (e *env) issueURL(id string) string { return e.base() + "/" + id + "/issue" }

func (e *env) pdfURL(id string) string { return e.base() + "/" + id + "/pdf" }

func (e *env) issueWith(id, key string) (int, []byte) {
	e.T.Helper()
	resp := reqtest.Do(e.T, http.MethodPost, e.issueURL(id), e.SignedIn, reqtest.Header("Idempotency-Key", key)) //nolint:bodyclose // ReadBody closes the body
	status := resp.StatusCode
	return status, reqtest.ReadBody(e.T, resp)
}

func (e *env) issue(id string) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodPost, e.issueURL(id), http.StatusOK, e.SignedIn, reqtest.Header("Idempotency-Key", issueKey))
}

// paidDraft is a draft with one prenatal line charging 5000 on an Engagement
// whose Client has paid 10000.
func (e *env) paidDraft() superbill.DraftView {
	e.T.Helper()
	e.payment(e.invoice(), "manual", 10000, nil)
	e.visitAt(time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	line := goodLine()
	line.VisitID = draft.Lines[0].VisitID
	line.StaffID = draft.Lines[0].StaffID
	minutes := 70
	line.Minutes = &minutes
	return e.replace(draft.SuperbillID, line)
}

func (e *env) fillDetails() {
	e.T.Helper()
	e.Exec(`UPDATE staff SET npi = $2, certification = $3 WHERE id = $1`, e.Staff.ID, npi, certified)
	e.Exec(`UPDATE practices SET billing_name = 'Okonkwo Birth Support LLC', billing_address_line1 = '12 Main St',
		billing_address_locality = 'Rochester', billing_address_region = 'NY', billing_address_postal_code = '14604',
		billing_phone = '585-555-0100', billing_ein = '123456789', billing_npi = '1111111112' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE clients SET date_of_birth = '1991-05-04', address_line1 = '9 Elm St', address_locality = 'Rochester',
		address_region = 'NY', address_postal_code = '14607' WHERE id = $1`, e.Engagement.Client.ID)
}

func TestASuperbillIsMadeAndIssuedWithMedicaidBillingOff(t *testing.T) {
	e := newEnv(t)
	if flag.Enabled(t.Context(), e.DB.App, flag.MedicaidBilling, e.Practice.ID) {
		t.Fatal("Medicaid billing is on for this Practice")
	}
	e.fillDetails()
	if got := e.issue(e.paidDraft().SuperbillID); got.Reference == nil {
		t.Fatalf("issued = %+v, want a reference", got)
	}
}

func TestIssue_FreezesTheDocumentAndClaimsTheNextReference(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	e.fillDetails()
	draft := e.paidDraft()

	got := e.issue(draft.SuperbillID)

	if got.Status != superbill.StatusIssued || got.Reference == nil || *got.Reference != firstReference {
		t.Fatalf("status %q reference %v, want issued SB-0001", got.Status, got.Reference)
	}
	if l := got.Lines[0]; l.Units != 4 || l.StaffNPI == nil || *l.StaffNPI != npi {
		t.Fatalf("line = %+v, want 4 units and the doula's NPI", l)
	}
	second := e.startDraftWithLine(t)
	if ref := e.issueWithKey(second, otherKey).Reference; ref == nil || *ref != "SB-0002" {
		t.Fatalf("second reference = %v, want SB-0002", ref)
	}
}

func (e *env) issueWithKey(id, key string) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodPost, e.issueURL(id), http.StatusOK, e.SignedIn, reqtest.Header("Idempotency-Key", key))
}

func (e *env) startDraftWithLine(t *testing.T) string {
	t.Helper()
	return e.draftCharging(1000).SuperbillID
}

// issuedInNewYork is Nadia's paid draft, issued by a Practice in New York.
func issuedInNewYork(t *testing.T) (*env, superbill.DraftView) {
	t.Helper()
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	return e, draft
}

func TestIssue_ThePDFCarriesWhatAPayerReads(t *testing.T) {
	e, draft := issuedInNewYork(t)

	pdf := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn)

	if !strings.Contains(pdf.Disposition, "superbill-SB-0001.pdf") || !strings.HasPrefix(string(pdf.Body), "%PDF-") {
		t.Fatalf("disposition %q, want superbill-SB-0001.pdf", pdf.Disposition)
	}
	want := []string{
		"Superbill",
		"Reference: SB-0001",
		"Issued: Mar 20, 2027",
		"Provider",
		"Okonkwo Birth Support LLC",
		"12 Main St",
		"Rochester, NY, 14604",
		"Phone: 585-555-0100",
		"EIN: 123456789",
		"Billing NPI: 1111111112",
		"Patient",
		"Nadia Haddad",
		"Date of birth: May 4, 1991",
		"9 Elm St",
		"Rochester, NY, 14607",
		"Insurer: ______________________________",
		"Member ID: ______________________________",
		"Group number: ______________________________",
		"Services",
		"Mar 1, 2027 | Prenatal visit | T1032 | 4 units | $50.00",
		"Place of service: 12 Home | Diagnosis: Z32.2",
		"Provider: " + e.Staff.Name + " | NPI: " + npi + " | Taxonomy: 374J00000X",
		"Certification: " + certified,
		"Total charges: $50.00",
		"Payments",
		"Mar 20, 2027 | Cash | $100.00",
		"Total paid for the whole course of care: $100.00",
		"This Superbill itemizes care that has been paid for. The payer decides whether to reimburse the patient.",
	}
	if got := strings.Split(pdftext.Text(pdf.Body), "\n"); strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("PDF text =\n%q\nwant\n%q", got, want)
	}
	for line := range strings.SplitSeq(pdftext.Text(pdf.Body), "\n") {
		if strings.Contains(strings.ToLower(line), "will pay") || strings.Contains(strings.ToLower(line), "will reimburse") {
			t.Errorf("line %q promises payment", line)
		}
	}
}

func TestIssue_LaterEditsLeaveThePDFTextUnchanged(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	e.fillDetails()
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	before := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn).Body

	e.Exec(`UPDATE clients SET given_name = 'Someone', date_of_birth = '2000-01-01', address_line1 = '1 Other Rd' WHERE id = $1`, e.Engagement.Client.ID)
	e.Exec(`UPDATE staff SET npi = '1111111112', certification = 'Other', first_name = 'Renamed' WHERE id = $1`, e.Staff.ID)
	e.Exec(`UPDATE practices SET billing_name = 'Other LLC', billing_ein = '999999999', billing_npi = NULL WHERE id = $1`, e.Practice.ID)

	after := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn).Body
	if pdftext.Text(before) != pdftext.Text(after) {
		t.Fatalf("PDF text changed after the records behind it were edited:\n%s\n---\n%s", pdftext.Text(before), pdftext.Text(after))
	}
	view := reqtest.Expect[superbill.DraftView](t, http.MethodGet, e.base()+"/"+draft.SuperbillID, http.StatusOK, e.SignedIn)
	if l := view.Lines[0]; *l.StaffNPI != npi {
		t.Fatalf("issued line NPI = %q, want the frozen %q", *l.StaffNPI, npi)
	}
}

func TestIssue_SameKeyIssuesOneSuperbill(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()

	first, firstBody := e.issueWith(draft.SuperbillID, issueKey)
	second, secondBody := e.issueWith(draft.SuperbillID, issueKey)

	if first != http.StatusOK || second != http.StatusOK || string(firstBody) != string(secondBody) {
		t.Fatalf("statuses %d and %d, bodies equal %v, want 200, 200 and the same answer", first, second, string(firstBody) == string(secondBody))
	}
	if n := e.activityCount("superbill_issued"); n != 1 {
		t.Fatalf("issued entries = %d, want 1", n)
	}
	if next := testdb.Scalar[int](t, e.DB.Admin, `SELECT next_superbill_sequence FROM practices WHERE id = $1`, e.Practice.ID); next != 2 {
		t.Fatalf("next sequence = %d, want 2 after one claim", next)
	}
}

func TestIssue_ABillByHandPracticeIssuesTheSameAsACardPractice(t *testing.T) {
	for _, mode := range []string{"by_hand", "stripe"} {
		t.Run(mode, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`UPDATE practices SET billing_mode = $2::practice_billing_mode WHERE id = $1`, e.Practice.ID, mode)
			draft := e.paidDraft()

			if got := e.issue(draft.SuperbillID); got.Status != superbill.StatusIssued {
				t.Fatalf("status %q, want issued", got.Status)
			}
		})
	}
}

func TestIssue_RefusesEachRuleWithItsOwnDetailsKey(t *testing.T) {
	const future = "2027-03-21"
	tests := []struct {
		name   string
		setup  func(e *env, draft superbill.DraftView)
		status int
		key    string
	}{
		{"no lines", func(e *env, d superbill.DraftView) { e.replace(d.SuperbillID) }, http.StatusConflict, "lines"},
		{"fewer than one unit", func(e *env, d superbill.DraftView) {
			e.Exec(`UPDATE superbill_lines SET units = 0 WHERE superbill_id = $1`, d.SuperbillID)
		}, http.StatusConflict, "lines[0].units"},
		{"a Claim still paid for the Visit", func(e *env, d superbill.DraftView) {
			e.Exec(`WITH c AS (INSERT INTO claims (practice_id, engagement_id, created_by) SELECT practice_id, engagement_id, $2 FROM superbills WHERE id = $1
			          RETURNING id, practice_id)
			        INSERT INTO claim_visits (practice_id, claim_id, visit_id, live, withdrawal)
			        SELECT c.practice_id, c.id, l.visit_id, false, 'refused' FROM c, superbill_lines l WHERE l.superbill_id = $1`, d.SuperbillID, e.Staff.ID)
		}, http.StatusConflict, "lines[0].visitId"},
		{"future date", func(e *env, d superbill.DraftView) {
			e.Exec(`UPDATE superbill_lines SET service_date = $2 WHERE superbill_id = $1`, d.SuperbillID, future)
		}, http.StatusConflict, "lines[0].serviceDate"},
		{"over the amount paid", func(e *env, d superbill.DraftView) {
			e.Exec(`UPDATE superbill_lines SET charge_cents = 10001 WHERE superbill_id = $1`, d.SuperbillID)
		}, http.StatusConflict, "amountPaid"},
		{"contractor with no attachment", func(e *env, d superbill.DraftView) {
			contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
			e.Exec(`UPDATE superbill_lines SET staff_id = $2 WHERE superbill_id = $1`, d.SuperbillID, contractor.ID)
		}, http.StatusConflict, "lines[0].staffId"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			draft := e.paidDraft()
			tc.setup(e, draft)

			status, body := e.issueWith(draft.SuperbillID, issueKey)

			if status != tc.status {
				t.Fatalf("status %d body %s, want %d", status, body, tc.status)
			}
			var refusal struct {
				Details map[string]string `json:"details"`
			}
			if err := json.Unmarshal(body, &refusal); err != nil {
				t.Fatal(err)
			}
			if _, ok := refusal.Details[tc.key]; !ok || len(refusal.Details) != 1 {
				t.Fatalf("details = %v, want exactly %q", refusal.Details, tc.key)
			}
			if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM superbills WHERE id = $1`, draft.SuperbillID); status != "draft" {
				t.Fatalf("status after a refusal = %q, want draft", status)
			}
			if e.activityCount("superbill_issued") != 0 {
				t.Fatal("a refusal wrote an issued entry")
			}
		})
	}
}

func TestIssue_At2amRefusesAVisitMovedSinceTheDraftWasSaved(t *testing.T) {
	e := newEnv(t, fixture.At(twoAM))
	draft := e.paidDraft()
	visitID := *draft.Lines[0].VisitID
	e.Exec(`UPDATE visits SET scheduled_at = $2, scheduled_end_at = $3 WHERE id = $1`, visitID, twoAM.Add(-4*time.Hour), twoAM.Add(4*time.Hour))

	status, body := e.issueWith(draft.SuperbillID, issueKey)

	if status != http.StatusConflict {
		t.Fatalf("status %d body %s, want 409 while the Visit goes on", status, body)
	}
	wantNotOver(t, body, "lines[0].visitId")
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM superbills WHERE id = $1`, draft.SuperbillID); got != string(superbill.StatusDraft) || e.activityCount("superbill_issued") != 0 {
		t.Fatalf("status after a refusal = %q, want a draft and no issued entry", got)
	}

	e.Exec(`UPDATE visits SET started_at = scheduled_at, duration_minutes = 180 WHERE id = $1`, visitID)
	e.issueWithKey(draft.SuperbillID, otherKey)
}

func TestIssue_AContractorWithAGrantedAttachmentMayBeNamed(t *testing.T) {
	e := newEnvAs(t, []fixture.StaffOption{fixture.Owner(), fixture.Contractor()}, fixture.Attached())
	draft := e.paidDraft()

	if got := e.issue(draft.SuperbillID); got.Status != superbill.StatusIssued {
		t.Fatalf("status %q, want issued", got.Status)
	}
}

func TestIssue_ThePaidRuleCountsSuperbillsAlreadyIssued(t *testing.T) {
	e := newEnv(t)
	first := e.paidDraft()
	e.issue(first.SuperbillID)
	second := e.draftCharging(5001)

	status, _ := e.issueWith(second.SuperbillID, otherKey)

	if status != http.StatusConflict {
		t.Fatalf("status %d, want 409 for 5000 + 5001 against 10000 paid", status)
	}
}

func TestIssue_AnUnrelatedDraftNeitherBlocksAnIssueNorIsCounted(t *testing.T) {
	e := newEnv(t)
	first := e.paidDraft()
	other := e.draftCharging(5001)

	if status, _ := e.issueWith(first.SuperbillID, issueKey); status != http.StatusOK {
		t.Fatalf("status %d, want 200: a draft claims nothing against 10000 paid", status)
	}
	if status, _ := e.issueWith(other.SuperbillID, otherKey); status != http.StatusConflict {
		t.Fatalf("status %d, want 409 once 5000 is issued and 5001 would follow", status)
	}
}

func TestIssue_AVoidSuperbillIsNotCounted(t *testing.T) {
	e := newEnv(t)
	first := e.paidDraft()
	e.issue(first.SuperbillID)
	e.Exec(`UPDATE superbills SET status = 'voided', voided_at = now() WHERE id = $1`, first.SuperbillID)
	second := e.draftCharging(10000)

	if status, _ := e.issueWith(second.SuperbillID, otherKey); status != http.StatusOK {
		t.Fatalf("status %d, want 200 once the issued Superbill is void", status)
	}
}

func TestIssue_OnlyADraftCanBeIssued(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)

	if status, _ := e.issueWith(draft.SuperbillID, otherKey); status != http.StatusConflict {
		t.Fatalf("status %d, want 409 for a Superbill already issued", status)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.linesURL(draft.SuperbillID), http.StatusConflict, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{}))
}

func TestIssueAndDownload_RecordTheActorAndNoIdentity(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn)

	for _, action := range []string{"superbill_issued", "superbill_downloaded"} {
		var actorKind, actorStaff string
		if err := e.DB.Admin.QueryRowContext(t.Context(),
			`SELECT actor_kind::text, actor_staff_id::text FROM activity WHERE action = $1`, action,
		).Scan(&actorKind, &actorStaff); err != nil {
			t.Fatal(err)
		}
		got := e.latestDiff(action)
		diff := fmt.Sprint(got)
		if actorKind != staffActor || actorStaff != e.Staff.ID || len(got) != 4 || got["superbillId"] != draft.SuperbillID || got["reference"] != "SB-0001" || got["totalCents"] != float64(5000) || got["lineCount"] != float64(1) {
			t.Fatalf("%s: actor %s/%s diff %s, want the staff actor and exactly superbillId, reference, totalCents, lineCount", action, actorKind, actorStaff, diff)
		}
	}
}

func TestDownload_RefusesADraftAnotherEngagementsAndAnErasedClients(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()
	reqtest.ExpectStatus(t, http.MethodGet, e.pdfURL(draft.SuperbillID), http.StatusNotFound, e.SignedIn)

	e.issue(draft.SuperbillID)
	e.Exec(`UPDATE superbills SET client_given_name = NULL, client_family_name = NULL, client_date_of_birth = NULL WHERE id = $1`, draft.SuperbillID)
	reqtest.ExpectStatus(t, http.MethodGet, e.pdfURL(draft.SuperbillID), http.StatusGone, e.SignedIn)
	if n := e.activityCount("superbill_downloaded"); n != 0 {
		t.Fatalf("downloaded entries = %d, want none for a refusal", n)
	}

	other := e.AnotherEngagement()
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/engagements/"+other.ID+"/superbills/"+draft.SuperbillID+"/pdf"), http.StatusNotFound, e.SignedIn)
}

func TestCheck_ReadsTheDraftWithTheDetailsItWouldFreeze(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Nadia Haddad")))
	e.fillDetails()
	draft := e.paidDraft()

	got := reqtest.Expect[superbill.PreviewResponse](t, http.MethodGet, e.base()+"/"+draft.SuperbillID+"/check", http.StatusOK, e.SignedIn)

	if got.Client.GivenName != "Nadia Haddad" || *got.Client.DateOfBirth != "1991-05-04" || *got.Provider.EIN != "123456789" || len(got.Draft.Lines) != 1 {
		t.Fatalf("preview = %+v", got)
	}
	e.issue(draft.SuperbillID)
	reqtest.ExpectStatus(t, http.MethodGet, e.base()+"/"+draft.SuperbillID+"/check", http.StatusConflict, e.SignedIn)
}

func TestAnIssuedSuperbillIsImmutableInTheDatabase(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()
	e.issue(draft.SuperbillID)
	id := draft.SuperbillID

	refused := []string{
		`UPDATE superbills SET reference = 'SB-9999' WHERE id = $1`,
		`UPDATE superbills SET amount_paid_cents = 1 WHERE id = $1`,
		`UPDATE superbills SET client_given_name = 'Other' WHERE id = $1`,
		`UPDATE superbills SET provider_ein = '1' WHERE id = $1`,
		`UPDATE superbills SET status = 'draft' WHERE id = $1`,
		`UPDATE superbill_lines SET charge_cents = 1 WHERE superbill_id = $1`,
		`UPDATE superbill_lines SET live = true, staff_npi = 'x' WHERE superbill_id = $1`,
		`DELETE FROM superbill_lines WHERE superbill_id = $1`,
		`INSERT INTO superbill_lines (practice_id, superbill_id, position, service_date, service_type, procedure_code, units, place_of_service, diagnosis_code, charge_cents)
		   SELECT practice_id, id, 9, '2027-03-01', 'prenatal', 'T1032', 1, '12', 'Z32.2', 1 FROM superbills WHERE id = $1`,
	}
	for _, statement := range refused {
		if _, err := e.DB.Admin.ExecContext(t.Context(), statement, id); err == nil {
			t.Errorf("%s succeeded, want the database to refuse it", statement)
		}
	}
	allowed := []string{
		`UPDATE superbills SET client_given_name = NULL, client_date_of_birth = NULL, client_address_line1 = NULL WHERE id = $1`,
		`UPDATE superbills SET status = 'voided', voided_at = now(), void_reason = 'typo' WHERE id = $1`,
		`UPDATE superbill_lines SET live = false WHERE superbill_id = $1`,
		`UPDATE superbills SET void_reason = NULL WHERE id = $1`,
	}
	for _, statement := range allowed {
		if _, err := e.DB.Admin.ExecContext(t.Context(), statement, id); err != nil {
			t.Errorf("%s: %v, want it allowed", statement, err)
		}
	}
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE superbills SET status = 'issued' WHERE id = $1`, id); err == nil {
		t.Error("a voided Superbill became issued again")
	}
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE superbill_lines SET live = true WHERE superbill_id = $1`, id); err == nil {
		t.Error("a void line became live again")
	}
}

func (e *env) departedDoulaDraft(leave func(colleague fixture.StaffRecord)) (superbill.DraftView, fixture.StaffRecord) {
	e.T.Helper()
	colleague := e.Colleague(fixture.Doula())
	e.payment(e.invoice(), "manual", 10000, nil)
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`,
		e.Engagement.ID, colleague.ID, time.Date(2027, 3, 1, 15, 0, 0, 0, time.UTC))
	draft := e.startDraft()
	e.Exec(`UPDATE superbill_lines SET units = 1 WHERE superbill_id = $1`, draft.SuperbillID)
	leave(colleague)
	return draft, colleague
}

func (e *env) expectLineRefused(draft superbill.DraftView, message string) {
	e.T.Helper()
	status, body := e.issueWith(draft.SuperbillID, issueKey)
	if status != http.StatusConflict || !strings.Contains(string(body), "lines[0].staffId") || !strings.Contains(string(body), message) {
		e.T.Fatalf("status %d body %s, want 409 naming lines[0].staffId and %q", status, body, message)
	}
}

func (e *env) latestDiff(action string) map[string]any {
	e.T.Helper()
	var diff string
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT diff::text FROM activity WHERE action = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, action).Scan(&diff); err != nil {
		e.T.Fatal(err)
	}
	var got map[string]any
	if err := json.Unmarshal([]byte(diff), &got); err != nil {
		e.T.Fatal(err)
	}
	return got
}

func (e *env) frozenStaffName(draft superbill.DraftView) *string {
	e.T.Helper()
	return testdb.Scalar[*string](e.T, e.DB.Admin, `SELECT staff_name FROM superbill_lines WHERE superbill_id = $1`, draft.SuperbillID)
}

func TestIssue_ADoulaWhoLeftWithAMembershipRecordIsFrozenUnderHerName(t *testing.T) {
	e := newEnv(t)
	draft, colleague := e.departedDoulaDraft(func(c fixture.StaffRecord) {
		testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, c.ID)
		testdb.EndMembership(t, e.DB, e.Practice.ID, c.ID, e.Staff.ID)
	})

	e.issue(draft.SuperbillID)

	if name := e.frozenStaffName(draft); name == nil || *name != colleague.Name {
		t.Fatalf("frozen name = %v, want %q", name, colleague.Name)
	}
}

func TestIssue_ADepartedDoulaNeedsAGrantedAttachment(t *testing.T) {
	e := newEnv(t)
	draft, _ := e.departedDoulaDraft(func(c fixture.StaffRecord) { testdb.EndMembership(t, e.DB, e.Practice.ID, c.ID, e.Staff.ID) })

	e.expectLineRefused(draft, superbill.MsgNoAttachment)
}

func TestIssue_ADoulaWhoseNameNoReaderCanResolveIsRefused(t *testing.T) {
	e := newEnv(t)
	draft, _ := e.departedDoulaDraft(func(c fixture.StaffRecord) {
		testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, c.ID)
		testdb.RemoveMembership(t, e.DB, c.ID)
	})

	e.expectLineRefused(draft, superbill.MsgUnnameableDoula)
}

func TestIssue_ADeletedDoulaIsRefused(t *testing.T) {
	e := newEnv(t)
	draft, _ := e.departedDoulaDraft(func(c fixture.StaffRecord) {
		testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, c.ID)
		e.Exec(`UPDATE staff SET deleted_at = now() WHERE id = $1`, c.ID)
	})

	e.expectLineRefused(draft, superbill.MsgUnnameableDoula)
}

func TestIssue_TheActivityTotalIsThisSuperbillsLinesOnly(t *testing.T) {
	e := newEnv(t)
	first := e.paidDraft()
	e.issue(first.SuperbillID)
	second := e.draftCharging(2500)

	e.issueWithKey(second.SuperbillID, otherKey)

	got := e.latestDiff("superbill_issued")
	if got["totalCents"] != float64(2500) {
		t.Fatalf("second issue totalCents = %v, want 2500 (its own lines)", got["totalCents"])
	}
}

func TestIssue_FreezesTheIssueDateInThePracticesZoneThatDay(t *testing.T) {
	e, draft := issuedInNewYork(t)

	e.Exec(`UPDATE practices SET timezone = 'Pacific/Auckland' WHERE id = $1`, e.Practice.ID)

	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT issued_on::text FROM superbills WHERE id = $1`, draft.SuperbillID); got != todayDay {
		t.Fatalf("issued_on = %q, want %s", got, todayDay)
	}
	pdf := reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(draft.SuperbillID), e.SignedIn)
	if text := pdftext.Text(pdf.Body); !strings.Contains(text, "Issued: Mar 20, 2027") {
		t.Fatalf("PDF text = %q, want the issue date to stay Mar 20, 2027 after a zone change", text)
	}
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE superbills SET issued_on = '2027-03-21' WHERE id = $1`, draft.SuperbillID); err == nil {
		t.Error("an issued Superbill's issue date changed, want the database to refuse it")
	}
}
