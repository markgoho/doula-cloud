package portal_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
)

// TestDetailHandler_PaidBy is #3381's one portal line: the payer's name, only
// for a Medicaid, Managed Care or TRICARE Payer in force today that an
// Eligibility check has confirmed.
const (
	start   = "2027-01-01"
	tricare = "tricare"
)

func TestDetailHandler_PaidBy(t *testing.T) {
	cases := []struct {
		name      string
		kind      string
		plan      string
		confirmed bool
		from, to  string
		want      string
	}{
		{"an unconfirmed Payer shows nothing", "medicaid_ffs", "medicaid-ny", false, start, "", ""},
		{"a confirmed fee-for-service Payer names its plan", "medicaid_ffs", "medicaid-ny", true, start, "", "New York Medicaid"},
		{"a confirmed Managed Care Payer names its plan", "medicaid_managed_care", "mmc-ny-fidelis", true, start, "2027-12-31", "Fidelis Care"},
		{"a confirmed TRICARE Payer with no plan reads TRICARE", tricare, "", true, start, "", "TRICARE"},
		{"a Payer that has ended shows nothing", tricare, "", true, start, "2027-02-14", ""},
		{"a Payer that has not begun shows nothing", tricare, "", true, "2027-02-16", "", ""},
		{"commercial insurance shows nothing", "commercial", "", true, start, "", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, fixture.At(time.Date(2027, 2, 15, 17, 0, 0, 0, time.UTC)))
			e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, plan, member_id, sex, effective_from, effective_to)
			        VALUES ($1, $2, $3, NULLIF($4, ''), 'AB12345C', 'F', $5, NULLIF($6, '')::date)`,
				e.Practice.ID, e.Engagement.ID, tc.kind, tc.plan, tc.from, tc.to)
			if tc.confirmed {
				e.Exec(`WITH check_row AS (
				            INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome)
				            SELECT practice_id, engagement_id, id, now(), effective_from, 'MCDNY', 'covered' FROM payer_periods WHERE engagement_id = $1
				            RETURNING id, payer_period_id)
				        UPDATE payer_periods SET confirmed_by_check_id = check_row.id FROM check_row WHERE payer_periods.id = check_row.payer_period_id`, e.Engagement.ID)
			}

			if got := e.detail().PaidBy; got != tc.want {
				t.Fatalf("paidBy = %q, want %q", got, tc.want)
			}
		})
	}
}
