package programenrollment

import (
	"context"
	"database/sql"
	"fmt"
)

// BillsAs is whether a Practice's Claims go out under a doula's own NPI or a
// group's.
type BillsAs string

// The two ways a Practice bills, and the answer before the NPIs are on file.
const (
	BillsAsIndividual BillsAs = "individual"
	BillsAsGroup      BillsAs = "group"
	BillsAsUnknown    BillsAs = "unknown"
)

// Biller is who the Practice's Claims name as the billing provider. It is
// derived from the NPIs on file and never stored (#3869): a person has one NPI
// of their own, so a billing NPI that is a Staff member's own NPI is an
// individual's, and any other is a group's.
type Biller struct {
	BillsAs BillsAs `json:"billsAs"`
	// NPI is the Practice's billing NPI, empty before one is entered.
	NPI string `json:"npi"`
	// Name is the individual's name, empty for a group.
	Name string `json:"name"`
	// staffID is the individual's, empty for a group.
	staffID string
	// departed is set when the billing NPI is one a doula of this Practice gave
	// care under and no member holds: that doula has left.
	departed bool
}

// signsAsGroup says a group is the billing provider and so signs a
// Certification Statement of its own. A departed doula's NPI is not a group's.
func (b Biller) signsAsGroup() bool { return b.BillsAs == BillsAsGroup && !b.departed }

// loadBiller reads the Biller. doulaNPIOnFile says whether there is a doula's
// NPI to compare with: with none, a billing NPI nobody holds is not known to be
// a group's.
func loadBiller(ctx context.Context, tx *sql.Tx, practiceID string, doulaNPIOnFile bool) (Biller, error) {
	b := Biller{BillsAs: BillsAsUnknown}
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(p.billing_npi, ''), COALESCE(who.name, ''), COALESCE(who.id::text, ''),
		        who.id IS NULL AND EXISTS (SELECT 1 FROM claim_lines cl WHERE cl.practice_id = p.id AND cl.rendering_npi = p.billing_npi)
		   FROM practices p
		   LEFT JOIN LATERAL (SELECT s.name, s.id FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
		                       WHERE pm.practice_id = p.id AND s.npi = p.billing_npi ORDER BY s.id LIMIT 1) who ON true
		  WHERE p.id = $1`, practiceID).Scan(&b.NPI, &b.Name, &b.staffID, &b.departed); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return b, fmt.Errorf("programenrollment: read biller: %w", err)
	}
	switch {
	case b.Name != "":
		b.BillsAs = BillsAsIndividual
	case b.NPI != "" && doulaNPIOnFile:
		b.BillsAs = BillsAsGroup
	}
	return b, nil
}
