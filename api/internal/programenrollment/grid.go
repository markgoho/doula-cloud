package programenrollment

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// Cell is one doula's standing with one program or plan.
type Cell struct {
	PayerID string `json:"payerId"`
	// Status is her enrollment's status, "none" before she records one.
	Status CellStatus `json:"status"`
	Readiness
}

// GridRow is one doula and her cells, one per column.
type GridRow struct {
	StaffID       string        `json:"staffId"`
	Name          string        `json:"name"`
	Cells         []Cell        `json:"cells"`
	Certification Certification `json:"certification"`
}

// Grid is Billing setup's doulas-by-programs table, as of Today.
type Grid struct {
	Today string `json:"today"`
	// Biller is who the Practice's Claims name as the billing provider.
	Biller Biller `json:"biller"`
	// Columns are the programs, then any plan somebody here is enrolled
	// with.
	Columns []Program `json:"columns"`
	Rows    []GridRow `json:"rows"`
	// GroupCertification is the group's own Certification Statement, there only
	// where the Practice bills as a group a program that asks for one.
	GroupCertification *Certification `json:"groupCertification,omitempty"`
	// CertificationAsked is there with GroupCertification.
	CertificationAsked *StatementAsked `json:"certificationAsked,omitempty"`
}

type doulaFacts struct {
	staffID, name, npi string
	enrollments        map[string]*Enrollment
}

func scanDoulas(ctx context.Context, tx *sql.Tx, practiceID string) ([]doulaFacts, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT pm.staff_id, s.name, COALESCE(s.npi, '')
		   FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
		  WHERE pm.practice_id = $1 AND 'doula' = ANY (pm.roles)
		  ORDER BY s.name, pm.staff_id`, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("programenrollment: list doulas: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []doulaFacts
	for rows.Next() {
		d := doulaFacts{enrollments: map[string]*Enrollment{}}
		if err := rows.Scan(&d.staffID, &d.name, &d.npi); err != nil {
			// coverage:ignore reason: plain columns always scan
			return nil, fmt.Errorf("programenrollment: scan doula: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("programenrollment: iterate doulas: %w", err)
	}
	return out, nil
}

func loadDoulas(ctx context.Context, tx *sql.Tx, practiceID string) ([]doulaFacts, error) {
	out, err := scanDoulas(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, err
	}
	for i := range out {
		list, err := loadEnrollments(ctx, tx, practiceID, out[i].staffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		for j := range list {
			out[i].enrollments[list[j].PayerID] = &list[j]
		}
	}
	return out, nil
}

func columns(f payerrates.File, doulas []doulaFacts) []Program {
	var out []Program
	for _, p := range Programs(f) {
		if !p.Plan || anyEnrolled(doulas, p.PayerID) {
			out = append(out, p)
		}
	}
	return out
}

func anyEnrolled(doulas []doulaFacts, payerID string) bool {
	for _, d := range doulas {
		if d.enrollments[payerID] != nil {
			return true
		}
	}
	return false
}

// asksGroupStatement says whether a program asks the Practice's group, as the
// billing provider, for a Certification Statement of its own.
func asksGroupStatement(f payerrates.File, b Biller) bool {
	return b.signsAsGroup() && slices.ContainsFunc(Programs(f), func(p Program) bool {
		payer, _ := f.Payer(p.PayerID)
		return payer.CertificationStatement != nil && payer.CertificationStatement.Group != nil
	})
}

// BuildGrid reads every doula of the Practice against every program, each
// cell derived by the same rule Ready answers.
func BuildGrid(ctx context.Context, tx *sql.Tx, practiceID string) (Grid, error) {
	f := payerrates.Must()
	on, err := today(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Grid{}, err
	}
	doulas, err := loadDoulas(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Grid{}, err
	}
	biller, err := loadBiller(ctx, tx, practiceID, slices.ContainsFunc(doulas, func(d doulaFacts) bool { return d.npi != "" }))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Grid{}, err
	}
	file, err := loadStatements(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Grid{}, err
	}
	group := file.group[biller.NPI]
	grid := Grid{Today: on, Biller: biller, Columns: columns(f, doulas), Rows: []GridRow{}}
	if asksGroupStatement(f, biller) {
		c := group.certification()
		grid.GroupCertification, grid.CertificationAsked = &c, statementAsked(f)
	}
	for _, d := range doulas {
		row := GridRow{
			StaffID:       d.staffID,
			Name:          d.name,
			Cells:         []Cell{},
			Certification: file.doula[d.staffID].certification(),
		}
		for _, col := range grid.Columns {
			payer, _ := f.Payer(col.PayerID)
			e := d.enrollments[col.PayerID]
			cell := Cell{PayerID: col.PayerID, Status: CellNone,
				Readiness: evaluate(payer, facts{enrollment: e, doula: file.doula[d.staffID], group: group, biller: biller, doulaNPI: d.npi}, on, on)}
			if e != nil {
				cell.Status = CellStatus(e.Status)
			}
			row.Cells = append(row.Cells, cell)
		}
		grid.Rows = append(grid.Rows, row)
	}
	return grid, nil
}

// GridHandler answers the doulas-by-programs grid. Owner and Admin,
// declared at the mount.
func GridHandler() apierr.Endpoint[Grid] {
	return staffauth.HandlerOf(func(w apierr.Reply[Grid], r *http.Request, c staffauth.Call) {
		grid, err := BuildGrid(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		w.JSON(http.StatusOK, grid)
	})
}
