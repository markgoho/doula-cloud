package claimcharge

import (
	"os"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// seedClaims is a Practice with two Claims on each Engagement, the first
// drafts of them still drafts and none with a charge.
func seedClaims(t *testing.T, db *testdb.DB, engagements, drafts int) string {
	t.Helper()
	practiceID := testdb.SeedPractice(t, db, "Charge Plan Practice")
	staffID := testdb.SeedStaffAtPractice(t, db, practiceID, "charge-plan-"+practiceID, []string{"owner"}, "employee")
	clientID, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Plan Client", practiceID+"@example.com", "active")
	if _, err := db.Admin.ExecContext(t.Context(), `
WITH e AS (
  INSERT INTO engagements (practice_id, client_id, kind, status)
  SELECT $1, $2, 'birth', 'active' FROM generate_series(1, $4::int) RETURNING id
), p AS (
  INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
  SELECT $1, id, 'medicaid_ffs', 'NY', 'medicaid-ny', 'AB12345C', 'F', '2027-01-01' FROM e RETURNING id, engagement_id
), n AS (
  SELECT p.id AS period_id, p.engagement_id, i, gen_random_uuid() AS claim_id, gen_random_uuid() AS version_id,
         row_number() OVER () AS at
    FROM p CROSS JOIN generate_series(1, 2) AS i
), c AS (
  INSERT INTO claims (id, practice_id, engagement_id) SELECT claim_id, $1, engagement_id FROM n
), v AS (
  INSERT INTO claim_versions (id, practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at)
  SELECT version_id, $1, claim_id, 1, '1', upper(substr(replace(claim_id::text, '-', ''), 1, 17)),
         CASE WHEN at <= $5::int THEN 'draft' ELSE 'frozen' END, CASE WHEN at <= $5::int THEN NULL ELSE now() END FROM n
), s AS (
  INSERT INTO visits (id, engagement_id, staff_id, started_at)
  SELECT gen_random_uuid(), engagement_id, $3, now() FROM n CROSS JOIN generate_series(1, 3) RETURNING id, engagement_id
), sn AS (
  SELECT id, engagement_id, row_number() OVER (PARTITION BY engagement_id) AS k FROM s
)
INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
                         procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region)
SELECT $1, n.version_id, sn.k, sn.id, '2027-03-01', 'medicaid-ny', 'nys-medicaid', n.period_id, 'perinatal', 'T1032', 1, '12', 'Z32.2', $3, 'nyc'
  FROM n JOIN sn ON sn.engagement_id = n.engagement_id AND (sn.k - 1) / 3 = n.i - 1`, practiceID, clientID, staffID, engagements, drafts); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return practiceID
}

func TestReadMissing_CountsTheDraftsWaitingUntilTheChargeIsSet(t *testing.T) {
	db := testdb.New(t)
	practiceID := seedClaims(t, db, 2, 3)
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	missing, err := ReadMissing(t.Context(), tx, practiceID)
	if err != nil || len(missing) != 1 || missing[0].ProcedureCode != "T1032" || missing[0].DraftClaims != 3 {
		t.Fatalf("missing = %+v, %v, want T1032 on 3 drafts", missing, err)
	}

	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO practice_claim_charges (practice_id, procedure_code, modifiers, unit, amount_cents) VALUES ($1, $2, $3, $4, 12000)`,
		practiceID, missing[0].ProcedureCode, Charge{Modifiers: missing[0].Modifiers}.key().modifiers, missing[0].Unit); err != nil {
		t.Fatal(err)
	}
	if missing, err = ReadMissing(t.Context(), tx, practiceID); err != nil || len(missing) != 0 {
		t.Fatalf("missing = %+v, %v, want none once the charge is set", missing, err)
	}
}

func TestReadMissing_LeavesOutAnErasedClientsDraft(t *testing.T) {
	db := testdb.New(t)
	practiceID := seedClaims(t, db, 1, 2)
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE practice_id = $1`, practiceID); err != nil {
		t.Fatal(err)
	}
	if missing, err := ReadMissing(t.Context(), db.BeginAs(t, testdb.Practice(practiceID)), practiceID); err != nil || len(missing) != 0 {
		t.Fatalf("missing = %+v, %v, want nothing asked for a Claim that cannot be sent", missing, err)
	}
}

// TestReadMissing_PlanAtScale reads one agency of 14 Doulas with 400 draft
// Claims beside 19 other Practices of the same size, and fails on a plan that
// scans every Practice's Claims. Run it deliberately:
//
//	RUN_PERF_TEST=1 go test ./internal/claimcharge/ -run TestReadMissing_PlanAtScale -v
func TestReadMissing_PlanAtScale(t *testing.T) {
	if os.Getenv("RUN_PERF_TEST") == "" {
		t.Skip("set RUN_PERF_TEST=1 to run (seeds thousands of rows)")
	}
	db := testdb.New(t)
	var practiceID string
	for range 20 {
		practiceID = seedClaims(t, db, 700, 400)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ANALYZE`); err != nil {
		t.Fatal(err)
	}

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	for _, line := range testdb.Column[string](t, tx, "EXPLAIN (ANALYZE, BUFFERS) "+draftServices, practiceID) {
		t.Log(line)
		if strings.Contains(line, "Seq Scan on claim") || strings.Contains(line, "JIT:") {
			t.Errorf("the read scans every Practice's Claims, or compiles its plan: %s", line)
		}
	}
	missing, err := ReadMissing(t.Context(), tx, practiceID)
	if err != nil || len(missing) != 1 || missing[0].DraftClaims != 400 {
		t.Fatalf("missing = %+v, %v, want one service on 400 drafts", missing, err)
	}
}
