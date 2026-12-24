package export_test

import (
	"strings"
	"testing"
)

func TestHandler_ExportCarriesClaimChargesAndNamesThemInTheReadme(t *testing.T) {
	const file = "claim_charge.csv"
	e := newEnv(t)
	e.Exec(`INSERT INTO practice_claim_charges (practice_id, procedure_code, modifiers, unit, amount_cents) VALUES ($1, 'T1032', 'U7', 'visit', 12000)`, e.Practice.ID)

	row := onlyRow(t, file, e.csvFile(file))

	for column, want := range map[string]string{"procedure_code": "T1032", "modifiers": "U7", "unit": "visit", amountCentsColumn: "12000"} {
		if got := row.get(column); got != want {
			t.Errorf("claim charge %s = %q, want %q", column, got, want)
		}
	}
	if !strings.Contains(e.archive()["README.txt"], file) {
		t.Errorf("README does not name %s", file)
	}
}
