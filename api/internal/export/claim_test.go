package export_test

import (
	"maps"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const (
	claimIDColumn    = "claim_id"
	versionIDColumn  = "version_id"
	recordedByColumn = "recorded_by_staff_id"
	yes              = "true"
	heldFile         = "held_claim_record.csv"
)

// claimRows are the ids of one Claim with a row in every claim table.
type claimRows struct{ claim, version, line, file, payment string }

// seedClaim files a Claim of one Visit on the Engagement and answers it with an
// acknowledgment, a status check and a remittance. pcn marks every row that
// has a free field, so a test can look for it anywhere in an archive.
func seedClaim(t *testing.T, e *env, engagement fixture.EngagementRecord, staffID, pcn string) claimRows {
	t.Helper()
	practiceID := engagement.Client.PracticeID
	period := scalar(t, e, `INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
	        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', 'AB12345C', 'F', '2027-01-01') RETURNING id`, practiceID, engagement.ID)
	r := claimRows{claim: scalar(t, e, `INSERT INTO claims (practice_id, engagement_id, paid_on) VALUES ($1, $2, '2027-03-18') RETURNING id`, practiceID, engagement.ID)}
	r.version = scalar(t, e, `INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at, recommendation_basis, recommendation_source)
	        VALUES ($1, $2, 1, '1', $3, 'frozen', now(), 'standing_order', 'https://example.org/order') RETURNING id`, practiceID, r.claim, pcn)
	visit := scalar(t, e, `INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-03-10T15:00:00Z') RETURNING id`, engagement.ID, staffID)
	e.Exec(`INSERT INTO claim_visits (practice_id, claim_id, visit_id) VALUES ($1, $2, $3)`, practiceID, r.claim, visit)
	r.line = scalar(t, e, `INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	        procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents, charge_cents)
	        VALUES ($1, $2, 1, $3, '2027-03-10', 'medicaid-ny', 'medicaid-ny', $4, 'perinatal', 'T1032', 1, '12', 'Z32.2', $5, 'rest-of-state', 9375, 12000) RETURNING id`,
		practiceID, r.version, visit, period, staffID)
	e.Exec(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at, outcome, clearinghouse_claim_id, answered_at)
	        VALUES ($1, $2, $3, 'sent', now(), now(), 'accepted', $4, now())`, practiceID, r.claim, r.version, "CH-"+pcn)
	acknowledged := scalar(t, e, `INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents)
	        VALUES ($1, 'acknowledgment', $2, now(), jsonb_build_object('patientControlNumber', $3::text)) RETURNING id`, practiceID, "277-"+pcn, pcn)
	e.Exec(`INSERT INTO claim_acknowledgments (practice_id, claim_id, version_id, file_id, accepted, payer_claim_number, received_at)
	        VALUES ($1, $2, $3, $4, true, $5, now())`, practiceID, r.claim, r.version, acknowledged, "ICN-"+pcn)
	checked := scalar(t, e, `INSERT INTO claim_files (practice_id, kind, received_at, received_by, contents)
	        VALUES ($1, 'status', now(), $2, jsonb_build_object('PatientControlNumber', $3::text)) RETURNING id`, practiceID, staffID, pcn)
	e.Exec(`INSERT INTO claim_status_checks (practice_id, claim_id, version_id, file_id, checked_by, checked_at, found, status)
	        VALUES ($1, $2, $3, $4, $5, now(), true, $6)`, practiceID, r.claim, r.version, checked, staffID, "Paid "+pcn)
	e.Exec(`INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at)
	        VALUES ($1, $2, $3, '2', '2027-06-10', '2027-06-15', $4, now())`, practiceID, r.claim, r.version, staffID)
	e.Exec(`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, answer, spoke_to, call_reference, answered_on, recorded_by, recorded_at)
	        VALUES ($1, $2, $3, 'denied', $4, 'CALL-1', '2027-03-20', $5, now())`, practiceID, r.claim, r.version, "Rep "+pcn, staffID)
	e.Exec(`INSERT INTO claim_review_steps (practice_id, claim_id, version_id, step, happened_on, sent_by, recorded_by, recorded_at)
	        VALUES ($1, $2, $3, 'asked', '2029-03-20', 'fax', $4, now())`, practiceID, r.claim, r.version, staffID)
	r.file = scalar(t, e, `INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents, raw)
	        VALUES ($1, 'remittance', $2, now(), jsonb_build_object('Claims', jsonb_build_array(jsonb_build_object('PatientControlNumber', $3::text))), convert_to($4, 'UTF8')) RETURNING id`,
		practiceID, "835-"+pcn, pcn, rawRemittance(pcn))
	r.payment = scalar(t, e, `INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, payer_name, paid_on, payer_claim_number,
	        status_code, paid_cents, adjustments, remark_codes, received_at)
	        VALUES ($1, $2, $3, $4, 'TRN-1', 'NEW YORK STATE MEDICAID', '2027-03-18', 'ICN-1', '1', 5000, '[{"code":"45"}]', '["N381"]', now()) RETURNING id`,
		practiceID, r.claim, r.version, r.file)
	e.Exec(`INSERT INTO claim_payment_lines (practice_id, payment_id, line_id, control_number, paid_cents, allowed_cents, adjustments, remark_codes)
	        VALUES ($1, $2, $3, '1', 5000, 8437, '[]', '[]')`, practiceID, r.payment, r.line)
	return r
}

func rawRemittance(pcn string) string {
	return `{"patientName":"Lovelace","patientControlNumber":"` + pcn + `"}`
}

func scalar(t *testing.T, e *env, query string, args ...any) string {
	t.Helper()
	var out string
	if err := e.DB.Admin.QueryRowContext(t.Context(), query, args...).Scan(&out); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return out
}

// claimFiles is every file the archive carries about Claims.
var claimFiles = []string{
	"claim.csv", "claim_version.csv", "claim_line.csv", "claim_visit.csv", "claim_submission.csv", "claim_acknowledgment.csv",
	"claim_status_check.csv", "claim_paper_filing.csv", "claim_payer_answer.csv", "claim_review_step.csv", "claim_file.csv", "claim_payment.csv", "claim_payment_line.csv",
}

func TestHandler_ExportCarriesEveryClaimTableAndNamesEachFileInTheReadme(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	r := seedClaim(t, e, e.Engagement, e.Staff.ID, "PCN1")

	files := e.archive()

	for _, name := range append([]string{"claim-files/"}, claimFiles...) {
		if !strings.Contains(files["README.txt"], name) {
			t.Errorf("README does not name %s", name)
		}
	}
	for name, cells := range map[string]map[string]string{
		"claim.csv":                {"id": r.claim, "engagement_id": e.Engagement.ID, "paid_on": "2027-03-18"},
		"claim_version.csv":        {"id": r.version, claimIDColumn: r.claim, "patient_control_number": "PCN1", statusColumn: "frozen", "recommendation_basis": "standing_order"},
		"claim_line.csv":           {"id": r.line, versionIDColumn: r.version, claimIDColumn: r.claim, "service_id": "perinatal", "region": "rest-of-state", "expected_cents": "9375", "charge_cents": "12000"},
		"claim_visit.csv":          {claimIDColumn: r.claim, "live": yes},
		"claim_submission.csv":     {versionIDColumn: r.version, statusColumn: "sent", "outcome": "accepted", "clearinghouse_claim_id": "CH-PCN1"},
		"claim_acknowledgment.csv": {versionIDColumn: r.version, "accepted": yes, "payer_claim_number": "ICN-PCN1"},
		"claim_status_check.csv":   {versionIDColumn: r.version, "checked_by_staff_id": e.Staff.ID, statusColumn: "Paid PCN1"},
		"claim_paper_filing.csv":   {versionIDColumn: r.version, "delay_reason": "2", "delay_ended_on": "2027-06-10", "mailed_on": "2027-06-15", recordedByColumn: e.Staff.ID},
		"claim_payer_answer.csv":   {versionIDColumn: r.version, "answer": "denied", "spoke_to": "Rep PCN1", "call_reference": "CALL-1", "answered_on": "2027-03-20", recordedByColumn: e.Staff.ID},
		"claim_review_step.csv":    {versionIDColumn: r.version, "step": "asked", "happened_on": "2029-03-20", "sent_by": "fax", recordedByColumn: e.Staff.ID},
		"claim_payment.csv":        {"id": r.payment, versionIDColumn: r.version, "file_id": r.file, "trace_number": "TRN-1", "paid_cents": "5000", "remark_codes": `["N381"]`},
		"claim_payment_line.csv":   {"payment_id": r.payment, "claim_line_id": r.line, "control_number": "1", "paid_cents": "5000", "allowed_cents": "8437"},
	} {
		row := onlyRow(t, name, parseCSV(t, files[name]))
		for column, want := range cells {
			if got := row.get(column); got != want {
				t.Errorf("%s %s = %q, want %q", name, column, got, want)
			}
		}
	}

	if rows := parseCSV(t, files["claim_file.csv"]); len(rows) != 4 {
		t.Fatalf("claim_file.csv rows = %d, want a header and three files", len(rows))
	}
	rawFile := "claim-files/" + r.file + ".json"
	if !strings.Contains(files["claim_file.csv"], rawFile) || files[rawFile] != rawRemittance("PCN1") {
		t.Errorf("%s = %q, want the remittance as received, named by claim_file.csv", rawFile, files[rawFile])
	}
}

func TestHandler_AClaimLineNotSentYetIsExportedWithNoRate(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	r := seedClaim(t, e, e.Engagement, e.Staff.ID, "PCN1")
	draft := scalar(t, e, `INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number)
	        SELECT practice_id, claim_id, 2, '1', 'PCN2' FROM claim_versions WHERE id = $1 RETURNING id`, r.version)
	e.Exec(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	        procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents, charge_cents)
	        SELECT practice_id, $2, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	               procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents, charge_cents
	          FROM claim_lines WHERE id = $1`, r.line, draft)

	rows := parseCSV(t, e.archive()["claim_line.csv"])

	if len(rows) != 3 {
		t.Fatalf("rows = %d, want a header and a line of each version", len(rows))
	}
	line := onlyRow(t, "claim_line.csv", [][]string{rows[0], rows[2]})
	if line.get(versionIDColumn) != draft {
		t.Fatalf("line = %+v, want the draft's", line)
	}
	for _, column := range []string{"payer_period_id", "region", "expected_cents"} {
		if got := line.get(column); got != "" {
			t.Errorf("%s = %q, want nothing until it is sent", column, got)
		}
	}
}

func TestHandler_ExportNeverCarriesAnotherPracticesClaims(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	other := fixture.Practice(t, e.DB)
	otherStaff := fixture.Staff(t, e.DB, other, fixture.Owner())
	seedClaim(t, e, fixture.Engagement(t, e.DB, other), otherStaff.ID, "THEIRS")

	files := e.archive()

	for _, name := range claimFiles {
		if rows := parseCSV(t, files[name]); len(rows) != 1 {
			t.Errorf("%s carries %d rows of another Practice", name, len(rows)-1)
		}
	}
	for name, content := range files {
		if strings.Contains(content, "THEIRS") || strings.HasPrefix(name, "claim-files/") {
			t.Errorf("%s carries another Practice's Claim", name)
		}
	}
}

func TestHandler_AnErasedClientsHeldRecordsAreExportedInTheirOwnFileWhileTheHoldIsOpen(t *testing.T) {
	e := newEnv(t, fixture.At(time.Date(2027, 4, 1, 12, 0, 0, 0, time.UTC)), fixture.WithEngagement())
	clientID := e.Engagement.Client.ID
	e.Exec(`UPDATE clients SET given_name = 'Ada', family_name = 'Byron', preferred_name = 'Addie', date_of_birth = '1990-04-05', address_line1 = '1 Elm St', address_line2 = 'Apt 2',
	        address_locality = 'Rochester', address_region = 'NY', address_postal_code = '14604' WHERE id = $1`, clientID)
	r := seedClaim(t, e, e.Engagement, e.Staff.ID, "PCN1")
	e.Exec(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome,
	                                        reported_first_name, reported_last_name, reported_date_of_birth)
	        SELECT practice_id, engagement_id, id, now() - interval '1 day', '2027-03-10', 'MCDNY', 'covered', 'ADA', 'BYRON-KING', '1990-05-04' FROM payer_periods`)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+clientID+"/erasure"), http.StatusOK, e.SignedIn)

	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+clientID+"/erasure-hold/told"), http.StatusOK, e.SignedIn)

	files := e.archive()

	held := onlyRow(t, heldFile, parseCSV(t, files[heldFile]))
	for column, want := range map[string]string{
		"client_id": clientID, "engagement_id": e.Engagement.ID, "given_name": "Ada", "family_name": "Byron", "preferred_name": "Addie",
		"date_of_birth": "1990-04-05", "address_line1": "1 Elm St", "address_line2": "Apt 2", "address_locality": "Rochester",
		"address_region": "NY", "address_postal_code": "14604", "member_id": "AB12345C", "sex": "F",
		"filed_first_name": "ADA", "filed_last_name": "BYRON-KING", "filed_date_of_birth": "1990-05-04", "told_by_staff_id": e.Staff.ID,
	} {
		if got := held.get(column); got != want {
			t.Errorf("%s %s = %q, want %q", heldFile, column, got, want)
		}
	}
	if held.get("payer_period_id") == "" || held.get("held_at") == "" {
		t.Errorf("%s = %+v, want the payer period and when it was held", heldFile, held)
	}
	if !strings.HasPrefix(held.get("client_notice"), "Most of your information has been deleted today.") || held.get("told_at") == "" {
		t.Errorf("%s = %+v, want the words for the Client and when they were given", heldFile, held)
	}
	if !strings.Contains(held.get("reason"), "law") {
		t.Errorf("%s reason = %q, want why it is held", heldFile, held.get("reason"))
	}
	rawFile := "claim-files/" + r.file + ".json"
	if files[rawFile] != rawRemittance("PCN1") || !strings.Contains(files["claim_file.csv"], rawFile) {
		t.Errorf("%s = %q, want the held file as received, named by claim_file.csv", rawFile, files[rawFile])
	}
	for name, content := range files {
		if name == heldFile || name == rawFile {
			continue
		}
		for _, value := range []string{"Byron", "AB12345C", "1990-04-05", "1 Elm St", "BYRON-KING", "1990-05-04"} {
			if strings.Contains(content, value) {
				t.Errorf("%s shows %q of an erased Client", name, value)
			}
		}
	}

	e.MoveClockTo(time.Date(2040, 1, 1, 12, 0, 0, 0, time.UTC))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+clientID+"/erasure-hold/finish"), http.StatusOK, e.As(e.Staff))
	files = e.archiveAs(e.As(e.Staff))
	if rows := parseCSV(t, files[heldFile]); len(rows) != 1 {
		t.Errorf("%s carries %d rows after the Erasure was finished", heldFile, len(rows)-1)
	}
	if _, ok := files[rawFile]; ok {
		t.Error("the archive carries a returned file after the Erasure was finished")
	}
}

func TestHandler_ExportNeverCarriesAnotherPracticesHeldRecords(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	other := fixture.Practice(t, e.DB)
	otherOwner := fixture.Staff(t, e.DB, other, fixture.Owner())
	engagement := fixture.Engagement(t, e.DB, other)
	r := seedClaim(t, e, engagement, otherOwner.ID, "THEIRS")
	reqtest.ExpectStatus(t, http.MethodPost, e.URL("/api/practices/"+other.ID+"/clients/"+engagement.Client.ID+"/erasure"), http.StatusOK, e.As(otherOwner))
	if held := scalar(t, e, `SELECT count(*) FROM client_erasure_holds WHERE practice_id = $1 AND finished_at IS NULL`, other.ID); held != "1" {
		t.Fatalf("holds of the other Practice = %s, want one open", held)
	}

	files := e.archive()

	if rows := parseCSV(t, files[heldFile]); len(rows) != 1 {
		t.Errorf("%s carries %d rows of another Practice", heldFile, len(rows)-1)
	}
	if _, ok := files["claim-files/"+r.file+".json"]; ok {
		t.Error("the archive carries another Practice's held file")
	}
}

func TestHandler_ASealedClaimEntryIsExportedSealed(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind)
	        VALUES ($1, 'engagement', $2, 'claim_file_received', '{"v": 1, "enc": "c2VhbGVk"}', 'system')`, e.Practice.ID, e.Engagement.ID)

	if content := e.archive()["activity.csv"]; !strings.Contains(content, `c2VhbGVk`) {
		t.Errorf("activity.csv = %s, want the sealed envelope as stored", content)
	}
}

func TestHandler_TheArchiveRecordsWhoseSealedValuesTheOwnerTook(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	seedClaim(t, e, e.Engagement, e.Staff.ID, "PCN1")
	held := e.AnotherEngagement()
	seedClaim(t, e, held, e.Staff.ID, "PCN2")
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL("/clients/"+held.Client.ID+"/erasure"), http.StatusOK, e.SignedIn)
	nothing := e.AnotherEngagement()

	files := e.archive()

	rows := parseCSV(t, files["sealed_read.csv"])
	got := map[string]string{}
	for _, row := range rows[1:] {
		r := onlyRow(t, "sealed_read.csv", [][]string{rows[0], row})
		if r.get("staff_id") != e.Staff.ID || r.get("source") != "archive" || r.get("read_at") == "" {
			t.Errorf("row = %+v, want the Owner's own archive", r)
		}
		got[r.get("client_id")] = r.get("fields")
	}
	want := map[string]string{
		e.Engagement.Client.ID: "claim_file member_id sex",
		held.Client.ID:         "address claim_file date_of_birth member_id name payer_spelling sex",
	}
	if !maps.Equal(got, want) || got[nothing.Client.ID] != "" {
		t.Errorf("reads = %v, want %v", got, want)
	}
}
