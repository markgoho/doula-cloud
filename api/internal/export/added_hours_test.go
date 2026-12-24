package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

const amountCentsColumn = "amount_cents"

func TestHandler_ExportsHoursAddedToAContract(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	contractID := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents, postpartum_minutes, hourly_cents, sent_at, signed_at)
		 VALUES ($1, 'signed', 'Agreement.', 45000, 600, 4500, now(), now()) RETURNING id`, e.Engagement.ID)
	e.Exec(`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, hourly_cents, amount_cents,
		     contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
		 VALUES ($1, $2, $3, 120, 4500, 9000, 45000, 54000, $4, now())`, e.Practice.ID, e.Engagement.ID, contractID, e.Staff.ID)
	e.Exec(`UPDATE contract_added_hours SET state = 'agreed', signed_at = now(), signer_full_name = 'Ada Client', signer_attestation = true,
		     signer_ip = '203.0.113.9', signed_pdf_object_path = 'contracts/x'`)

	row := onlyRow(t, "contract_added_hours.csv", e.csvFile("contract_added_hours.csv"))

	for column, want := range map[string]string{
		"contract_id": contractID, "state": "agreed", "minutes": "120", "overnight_minutes": "", amountCentsColumn: "9000",
		"contract_amount_before_cents": "45000", "contract_amount_after_cents": "54000", "added_by_staff_id": e.Staff.ID, "signer_full_name": "Ada Client",
	} {
		if got := row.get(column); got != want {
			t.Errorf("%s = %q, want %q", column, got, want)
		}
	}
}
