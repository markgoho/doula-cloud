package practicedeletion_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// heldClient is a Client erased, through the product's own Erasure, with a
// submitted Claim whose hold is open.
type heldClient struct{ practiceID, clientID, periodID, fileID string }

func newHeldClient(e *env, practice fixture.PracticeRecord, owner fixture.StaffRecord, pcn string) heldClient {
	e.T.Helper()
	engagement := fixture.Engagement(e.T, e.DB, practice)
	h := heldClient{practiceID: practice.ID, clientID: engagement.Client.ID}
	write := func(query string, args ...any) string {
		e.T.Helper()
		return testdb.Scalar[string](e.T, e.DB.Admin, query, args...)
	}
	write(`UPDATE clients SET family_name = 'Lovelace', date_of_birth = '1990-04-05', address_line1 = '1 Elm St' WHERE id = $1 RETURNING id`, h.clientID)
	h.periodID = write(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
	     VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', 'AB12345C', 'F', '2026-01-01') RETURNING id`, h.practiceID, engagement.ID)
	claimID := testdb.SeedClaim(e.T, e.DB, h.practiceID, engagement.ID)
	versionID := write(`UPDATE claim_versions SET patient_control_number = $2 WHERE claim_id = $1 RETURNING id`, claimID, pcn)
	visitID := write(`INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2) RETURNING id`, engagement.ID, owner.ID)
	write(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id,
	             service_id, procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region)
	      VALUES ($1, $2, 1, $3, '2026-12-01', 'medicaid-ny', 'medicaid-ny', $4, 'perinatal', 'T1032', 1, '12', 'Z32.2', $5, 'rest-of-state') RETURNING id`,
		h.practiceID, versionID, visitID, h.periodID, owner.ID)
	write(`UPDATE claim_versions SET status = 'frozen', frozen_at = now(), recommendation_basis = 'standing_order',
	             recommendation_source = 'https://example.org/standing-order' WHERE id = $1 RETURNING id`, versionID)
	write(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at, outcome, answered_at, problems)
	      VALUES ($1, $2, $3, 'sent', now(), now(), 'accepted', now(), '["Lovelace is over the limit"]') RETURNING id`, h.practiceID, claimID, versionID)
	h.fileID = write(`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents, raw)
	      VALUES ($1, 'remittance', $2, now(), jsonb_build_object('Claims', jsonb_build_array(jsonb_build_object('PatientControlNumber', $3::text))), '\x7b7d') RETURNING id`,
		h.practiceID, "835-"+pcn, pcn)
	reqtest.ExpectStatus(e.T, http.MethodPost, e.URL("/api/practices/"+h.practiceID+"/clients/"+h.clientID+"/erasure"), http.StatusOK, e.As(owner))
	return h
}

// requireHeld requires the Client's held values to be there, or every one of
// them to be gone.
func (h heldClient) requireHeld(t *testing.T, db *testdb.DB, want bool) {
	t.Helper()
	got := testdb.Scalar[string](t, db.Admin,
		`SELECT concat_ws(' ', h.given_name, h.family_name, h.preferred_name, h.date_of_birth, h.address_line1, p.member_id, p.sex,
		                  CASE WHEN f.raw IS NOT NULL THEN 'file' END, NULLIF(s.problems::text, '[]'))
		   FROM client_erasure_holds h, payer_periods p, claim_files f, claim_submissions s
		  WHERE h.client_id = $1 AND p.id = $2 AND f.id = $3 AND s.practice_id = h.practice_id`, h.clientID, h.periodID, h.fileID)
	if (got != "") != want {
		t.Errorf("held values of %s = %q, want them kept: %t", h.clientID, got, want)
	}
}

func TestWorker_FinalizeDestroysWhatAnErasureHeldAndCountsIt(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	other := fixture.Practice(t, e.DB)
	ours := newHeldClient(e, e.Practice, e.Staff, "PCN3907A")
	theirs := newHeldClient(e, other, fixture.Staff(t, e.DB, other, fixture.Owner()), "PCN3907B")
	ours.requireHeld(t, e.DB, true)
	theirs.requireHeld(t, e.DB, true)
	reqtest.ExpectStatus(t, http.MethodGet, e.URL("/api/practices/"+ours.practiceID+"/clients/"+ours.clientID+"/erasure-hold"), http.StatusOK, e.As(e.Staff))
	markPendingDeletion(t, e.DB, e.Practice.ID, time.Now())

	runAct(t, e.DB, e.Practice.ID, "finalize", &mail.FakeSender{})

	ours.requireHeld(t, e.DB, false)
	theirs.requireHeld(t, e.DB, true)
	if reads := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM sealed_reads WHERE client_id = $1 AND source = 'held_records'`, ours.clientID); reads != 1 {
		t.Errorf("records of who read the held values = %d, want the one kept through the Deletion", reads)
	}
	if ended := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT string_agg(practice_id || ' ' || (finished_at IS NOT NULL) || ' ' || (finished_by IS NULL), ' ' ORDER BY finished_at) FROM client_erasure_holds`,
	); ended != ours.practiceID+" true true "+theirs.practiceID+" false true" {
		t.Errorf("holds = %q, want ours finished by DoulaCloud and theirs open", ended)
	}
	if entries := testdb.Scalar[*string](t, e.DB.Admin,
		`SELECT string_agg(actor_kind::text || ' ' || (diff->>'claimFiles'), ',') FROM activity WHERE action = 'erasure_finished' AND subject_id = $1`, ours.clientID); entries == nil || *entries != "system 1" {
		t.Errorf("erasure_finished = %v, want one by DoulaCloud counting the file", entries)
	}
	var scope struct {
		HeldRecordsErased int `json:"heldRecordsErased"`
		ClaimFilesErased  int `json:"claimFilesErased"`
	}
	if err := json.Unmarshal([]byte(finalizedActivity(t, e.DB, "diff::text", e.Practice.ID)), &scope); err != nil {
		t.Fatal(err)
	}
	if scope.HeldRecordsErased != 1 || scope.ClaimFilesErased != 1 {
		t.Errorf("the finalized entry counts %+v, want one held record and one file", scope)
	}
}
