// Package programenrollment is a doula's Program enrollment and her New
// York Certification Statement (#3468, spec #3461), both on her Membership.
// A Program enrollment is the program or plan (a payer in the rates file),
// her ID with it, its status, its effective date, the date it must be
// revalidated by and, for New York, the group she is affiliated with. The
// doula writes her own; an Owner or Admin writes anyone's.
//
// Ready to bill is derived on read and never stored: Ready answers whether
// a doula can be billed to a program or plan on a date of service. #3473
// combines it with the Practice's Payer enrollment.
package programenrollment

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
)

// Status is where a Program enrollment stands.
type Status string

// The statuses of a Program enrollment.
const (
	StatusApplied Status = "applied"
	StatusActive  Status = "active"
	StatusEnded   Status = "ended"
)

// CellStatus is a Billing setup cell's status: an enrollment's, or none
// before she records one.
type CellStatus string

// The statuses a cell of the grid shows.
const (
	CellApplied CellStatus = "applied"
	CellActive  CellStatus = "active"
	CellEnded   CellStatus = "ended"
	CellNone    CellStatus = "none"
)

const (
	dateLayout    = "2006-01-02"
	friendlyDate  = "January 2, 2006"
	newYork       = "NY"
	maxProviderID = 40
)

// The reasons a doula cannot be billed to a program or plan on a date.
const (
	ReasonNotEnrolled          = "not_enrolled"
	ReasonApplied              = "applied"
	ReasonEnded                = "ended"
	ReasonNotStarted           = "not_started"
	ReasonRevalidationOverdue  = "revalidation_overdue"
	ReasonNoGroup              = "no_group_affiliation"
	ReasonNoCertification      = "no_certification_statement"
	ReasonCertificationExpired = "certification_statement_expired"
)

// Reason is one thing standing between a doula and being billed, in words
// a person reads on Billing setup.
type Reason struct {
	Code string `json:"code"`
	Text string `json:"text"`
}

// Readiness is the answer to "can doula D be billed to program or plan P
// on date X". Ready is true exactly when Reasons is empty.
type Readiness struct {
	Ready   bool     `json:"ready"`
	Reasons []Reason `json:"reasons"`
}

// Enrollment is one Program enrollment as the API shows it. Dates are
// YYYY-MM-DD, empty when not set.
type Enrollment struct {
	PayerID         string `json:"payerId"`
	PayerName       string `json:"payerName"`
	ProviderID      string `json:"providerId"`
	Status          Status `json:"status"`
	EffectiveFrom   string `json:"effectiveFrom"`
	RevalidationDue string `json:"revalidationDue"`
	GroupNPI        string `json:"groupNpi"`
}

// Certification is a doula's New York Certification Statement. DueOn is
// derived: one year after SignedOn. Both are empty before one is recorded.
type Certification struct {
	SignedOn string `json:"signedOn"`
	DueOn    string `json:"dueOn"`
}

// Program is a program or plan a doula can enroll with.
type Program struct {
	PayerID string `json:"payerId"`
	Name    string `json:"name"`
	// Plan is true for a Managed Care plan, which follows a program.
	Plan bool `json:"plan"`
	// NeedsGroup is true where the program asks for the group the doula is
	// affiliated with, and for the Certification Statement.
	NeedsGroup bool `json:"needsGroup"`
}

// Programs lists what a doula can enroll with: every Medicaid program or
// Managed Care plan the rates file names a clearinghouse for.
func Programs(f payerrates.File) []Program {
	var out []Program
	for _, p := range f.Payers {
		if p.Clearinghouse == nil || p.Kind == payerrates.KindCommercial {
			continue
		}
		out = append(out, Program{
			PayerID:    p.ID,
			Name:       p.Name,
			Plan:       p.Kind == payerrates.KindManagedCare,
			NeedsGroup: needsNewYorkRules(f, p),
		})
	}
	return out
}

func program(f payerrates.File, id string) (payerrates.Payer, bool) {
	for _, p := range Programs(f) {
		if p.PayerID == id {
			return f.Payer(id)
		}
	}
	return payerrates.Payer{}, false
}

func needsNewYorkRules(f payerrates.File, p payerrates.Payer) bool {
	return f.ProgramOf(p).Jurisdiction == newYork
}

// DueOn is the day a Certification Statement signed on signedOn comes up for
// renewal: one year on.
func DueOn(signedOn string) string {
	t, err := time.Parse(dateLayout, signedOn)
	if err != nil {
		return ""
	}
	return t.AddDate(1, 0, 0).Format(dateLayout)
}

func friendly(date string) string {
	t, err := time.Parse(dateLayout, date)
	if err != nil {
		return date
	}
	return t.Format(friendlyDate)
}

type facts struct {
	enrollment  *Enrollment
	signedOn    string
	practiceNPI string
}

// evaluate is the whole rule. Dates compare as YYYY-MM-DD strings.
func evaluate(f payerrates.File, p payerrates.Payer, in facts, on string) Readiness {
	var reasons []Reason
	add := func(code, text string) { reasons = append(reasons, Reason{Code: code, Text: text}) }
	e := in.enrollment
	switch {
	case e == nil:
		add(ReasonNotEnrolled, "No enrollment recorded")
	case e.Status == StatusApplied:
		add(ReasonApplied, "Enrollment applied for, not active yet")
	case e.Status == StatusEnded:
		add(ReasonEnded, "Enrollment ended")
	case e.EffectiveFrom == "" || e.EffectiveFrom > on:
		add(ReasonNotStarted, "Enrollment starts "+friendly(e.EffectiveFrom))
	case e.RevalidationDue != "" && e.RevalidationDue < on:
		add(ReasonRevalidationOverdue, "Revalidation was due "+friendly(e.RevalidationDue))
	}
	if needsNewYorkRules(f, p) {
		if e == nil || e.GroupNPI == "" || e.GroupNPI != in.practiceNPI {
			add(ReasonNoGroup, "Not affiliated with this Practice's group")
		}
		switch due := DueOn(in.signedOn); {
		case in.signedOn == "":
			add(ReasonNoCertification, "No Certification Statement on file")
		case due < on:
			add(ReasonCertificationExpired, "Certification Statement expired "+friendly(due))
		}
	}
	return Readiness{Ready: len(reasons) == 0, Reasons: nonNil(reasons)}
}

func nonNil(r []Reason) []Reason {
	if r == nil {
		return []Reason{}
	}
	return r
}

// ErrUnknownProgram is Ready's answer for a payer that is not a program or
// plan a doula enrolls with.
var ErrUnknownProgram = errors.New("programenrollment: not a program or plan")

// Ready answers whether the doula can be billed to the program or plan on a
// date of service (YYYY-MM-DD): an active Program enrollment that has
// started and is not past its revalidation date, and for New York an
// affiliation with this Practice's group (her group NPI is the Practice's
// NPI) and a Certification Statement signed within the year before. It
// reads the rates file, not the Practice's Payers: #3473 adds the Practice's
// own Payer enrollment to it.
func Ready(ctx context.Context, tx *sql.Tx, practiceID, staffID, payerID, on string) (Readiness, error) {
	f, err := payerrates.Load()
	if err != nil {
		// coverage:ignore reason: the embedded rates file parses at startup, not exercised by unit tests
		return Readiness{}, fmt.Errorf("programenrollment: rates: %w", err)
	}
	p, ok := program(f, payerID)
	if !ok {
		return Readiness{}, ErrUnknownProgram
	}
	in, err := loadFacts(ctx, tx, practiceID, staffID, payerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Readiness{}, err
	}
	return evaluate(f, p, in, on), nil
}

func loadFacts(ctx context.Context, tx *sql.Tx, practiceID, staffID, payerID string) (facts, error) {
	in := facts{}
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(to_char(pm.certification_statement_signed_on, 'YYYY-MM-DD'), ''),
		        COALESCE(p.billing_npi, '')
		   FROM practice_memberships pm
		   JOIN practices p ON p.id = pm.practice_id
		  WHERE pm.practice_id = $1 AND pm.staff_id = $2`,
		practiceID, staffID).Scan(&in.signedOn, &in.practiceNPI)
	if errors.Is(err, sql.ErrNoRows) {
		return in, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, fmt.Errorf("programenrollment: read facts: %w", err)
	}
	all, err := loadEnrollments(ctx, tx, practiceID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, err
	}
	for i := range all {
		if all[i].PayerID == payerID {
			in.enrollment = &all[i]
		}
	}
	return in, nil
}

const selectEnrollments = `
SELECT pe.payer_id, pe.provider_id, pe.status,
       COALESCE(to_char(pe.effective_from, 'YYYY-MM-DD'), ''),
       COALESCE(to_char(pe.revalidation_due, 'YYYY-MM-DD'), ''),
       pe.group_npi
  FROM program_enrollments pe
  JOIN practice_memberships pm ON pm.id = pe.membership_id
 WHERE pe.practice_id = $1 AND pm.staff_id = $2
 ORDER BY pe.payer_id`

func loadEnrollments(ctx context.Context, tx *sql.Tx, practiceID, staffID string) ([]Enrollment, error) {
	rows, err := tx.QueryContext(ctx, selectEnrollments, practiceID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("programenrollment: list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Enrollment{}
	for rows.Next() {
		var e Enrollment
		if err := rows.Scan(&e.PayerID, &e.ProviderID, &e.Status, &e.EffectiveFrom, &e.RevalidationDue, &e.GroupNPI); err != nil {
			// coverage:ignore reason: plain columns always scan
			return nil, fmt.Errorf("programenrollment: scan: %w", err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("programenrollment: iterate: %w", err)
	}
	return out, nil
}

func today(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	loc, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("programenrollment: timezone: %w", err)
	}
	return clock.Now(ctx).In(loc).Format(dateLayout), nil
}
