// Package programenrollment is a doula's Program enrollment and her New
// York Certification Statement (#3468, spec #3461), both on her Membership.
// A Program enrollment is the program or plan (a payer in the rates file),
// her ID with it, its status, its effective date, the date it must be
// revalidated by and, for New York, the group she is affiliated with. The
// doula writes her own; an Owner or Admin writes anyone's.
//
// Ready to bill is derived on read and never stored: Ready answers whether
// a doula's care on a date of service can be billed to a program or plan on
// the day the Claim is sent. #3473 combines it with the Practice's Payer
// enrollment.
package programenrollment

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"time"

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
	maxProviderID = 40
)

// The reasons a doula cannot be billed to a program or plan.
const (
	ReasonNotEnrolled          = "not_enrolled"
	ReasonApplied              = "applied"
	ReasonEnded                = "ended"
	ReasonNotStarted           = "not_started"
	ReasonRevalidationOverdue  = "revalidation_overdue"
	ReasonNoGroup              = "no_group_affiliation"
	ReasonNoBillingNPI         = "no_billing_npi"
	ReasonNoDoulaNPI           = "no_doula_npi"
	ReasonBillsAsAnother       = "bills_as_another_doula"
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
	// NeedsGroup is true where a group may bill the program only for a doula
	// affiliated with it. A doula who bills as an individual has no group.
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
			NeedsGroup: asksGroup(p),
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

func asksGroup(p payerrates.Payer) bool {
	return p.BillingProvider != nil && p.BillingProvider.GroupAffiliation
}

func individualOwnServicesOnly(p payerrates.Payer) bool {
	return p.BillingProvider != nil && p.BillingProvider.IndividualOwnServicesOnly
}

// DueOn is the last day a Certification Statement signed on signedOn is
// current: one year on, and February 28 for one signed on February 29, as the
// reminders and the Overview work it out in SQL.
func DueOn(signedOn string) string {
	t, err := time.Parse(dateLayout, signedOn)
	if err != nil {
		return ""
	}
	due := t.AddDate(1, 0, 0)
	if due.Day() != t.Day() {
		due = due.AddDate(0, 0, -1)
	}
	return due.Format(dateLayout)
}

// statementReason is what a missing or lapsed Certification Statement stops
// on the day a transaction is sent.
func statementReason(p payerrates.Payer, signedOn, sentOn string) (Reason, bool) {
	if p.CertificationStatement == nil {
		return Reason{}, false
	}
	switch due := DueOn(signedOn); {
	case signedOn == "":
		return Reason{Code: ReasonNoCertification,
			Text: "No Certification Statement on file. Enter the date signed in Program enrollments"}, true
	case due < sentOn:
		return Reason{Code: ReasonCertificationExpired, Text: "Certification Statement expired " + friendly(due) +
			". Sign a new one and enter its date in Program enrollments"}, true
	}
	return Reason{}, false
}

// StatementStops answers for a transaction about care already billed (a
// resend, a withdrawal, a status check) whether the doula's Certification
// Statement stops it on the day it is sent. A doula who has left the Practice
// has no date on file here and is not judged.
func StatementStops(ctx context.Context, tx *sql.Tx, practiceID, staffID, payerID, sentOn string) (Reason, bool, error) {
	p, _ := payerrates.Must().Payer(payerID)
	var signedOn string
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(to_char(certification_statement_signed_on, 'YYYY-MM-DD'), '')
		   FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, practiceID, staffID).Scan(&signedOn)
	if errors.Is(err, sql.ErrNoRows) {
		return Reason{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reason{}, false, fmt.Errorf("programenrollment: read statement: %w", err)
	}
	r, stops := statementReason(p, signedOn, sentOn)
	return r, stops, nil
}

func friendly(date string) string {
	t, err := time.Parse(dateLayout, date)
	if err != nil {
		return date
	}
	return t.Format(friendlyDate)
}

type facts struct {
	// hasLeft is true where the doula has no Membership at this Practice now.
	hasLeft    bool
	enrollment *Enrollment
	signedOn   string
	biller     Biller
	doulaNPI   string
}

// evaluate is the whole rule. The enrollment is judged on the date of service
// and the Certification Statement on the day the Claim is sent. Dates compare
// as YYYY-MM-DD strings.
func evaluate(p payerrates.Payer, in facts, on, sentOn string) Readiness {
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
	if r, stops := billerReason(p, in); stops {
		reasons = append(reasons, r)
	}
	if r, stops := statementReason(p, in.signedOn, sentOn); stops && !in.hasLeft {
		reasons = append(reasons, r)
	}
	return Readiness{Ready: len(reasons) == 0, Reasons: nonNil(reasons)}
}

func billerReason(p payerrates.Payer, in facts) (Reason, bool) {
	b := in.biller
	switch {
	case b.NPI == "":
		return Reason{Code: ReasonNoBillingNPI, Text: "No billing NPI on file for this Practice. Add it in Billing details"}, true
	case b.BillsAs == BillsAsIndividual && in.doulaNPI != b.NPI && individualOwnServicesOnly(p):
		return Reason{Code: ReasonBillsAsAnother, Text: "The billing NPI is " + b.Name +
			"'s own. To bill for this doula, enter a group's NPI in Billing details"}, true
	case in.doulaNPI == "":
		return Reason{Code: ReasonNoDoulaNPI, Text: "No NPI on file for this doula"}, true
	case b.BillsAs == BillsAsGroup && asksGroup(p) && (in.enrollment == nil || in.enrollment.GroupNPI != b.NPI):
		return Reason{Code: ReasonNoGroup, Text: "Not affiliated with this Practice's group"}, true
	}
	return Reason{}, false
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

// Ready answers whether the doula's care on a date of service can be billed
// to the program or plan by a Claim sent on sentOn (both YYYY-MM-DD, sentOn in
// the Practice's zone): an active Program enrollment that has started and is
// not past its revalidation date on the date of service, the NPIs a Claim
// names, an affiliation with the group where the Practice bills New York as
// one, and, for a payer that asks for a Certification Statement, one that is
// current on sentOn. It reads the rates file, not the Practice's Payers: #3473 adds the Practice's
// own Payer enrollment to it.
//
// A doula who has left is judged by the enrollment kept when the Membership
// ended, and not by a Certification Statement, as StatementStops does. npi is
// the one the Claim names, for a doula whose Staff row holds none any more.
func Ready(ctx context.Context, tx *sql.Tx, practiceID, staffID, npi, payerID, on, sentOn string) (Readiness, error) {
	f, err := payerrates.Load()
	if err != nil {
		// coverage:ignore reason: the embedded rates file parses at startup, not exercised by unit tests
		return Readiness{}, fmt.Errorf("programenrollment: rates: %w", err)
	}
	p, ok := program(f, payerID)
	if !ok {
		return Readiness{}, ErrUnknownProgram
	}
	in, err := loadFacts(ctx, tx, practiceID, staffID, npi, payerID, on)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Readiness{}, err
	}
	return evaluate(p, in, on, sentOn), nil
}

func loadFacts(ctx context.Context, tx *sql.Tx, practiceID, staffID, npi, payerID, on string) (facts, error) {
	in := facts{}
	err := tx.QueryRowContext(ctx,
		`SELECT pm.id IS NULL, COALESCE(to_char(pm.certification_statement_signed_on, 'YYYY-MM-DD'), ''), COALESCE(s.npi, $3)
		   FROM (SELECT $2::uuid AS id) doula
		   LEFT JOIN staff s ON s.id = doula.id
		   LEFT JOIN practice_memberships pm ON pm.staff_id = doula.id AND pm.practice_id = $1`,
		practiceID, staffID, npi).Scan(&in.hasLeft, &in.signedOn, &in.doulaNPI)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, fmt.Errorf("programenrollment: read facts: %w", err)
	}
	if in.biller, err = loadBiller(ctx, tx, practiceID, in.doulaNPI != ""); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, err
	}
	if in.doulaNPI != "" && in.doulaNPI == in.biller.NPI {
		in.biller.BillsAs = BillsAsIndividual
	}
	all, err := loadEnrollments(ctx, tx, practiceID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, err
	}
	all = slices.DeleteFunc(all, func(e Enrollment) bool { return e.PayerID != payerID })
	kept, err := scanEnrollments(ctx, tx, selectKept, practiceID, staffID, payerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return in, err
	}
	in.enrollment = enrollmentOn(append(all, kept...), on)
	return in, nil
}

// enrollmentOn is the newest enrollment that answers for a day: one that had
// started by then, or one recorded as ended. With none, it is the newest.
func enrollmentOn(newestFirst []Enrollment, on string) *Enrollment {
	for i, e := range newestFirst {
		if e.Status == StatusEnded || e.Status == StatusActive && e.EffectiveFrom != "" && e.EffectiveFrom <= on {
			return &newestFirst[i]
		}
	}
	if len(newestFirst) == 0 {
		return nil
	}
	return &newestFirst[0]
}

const selectKept = `
SELECT payer_id, '', status, COALESCE(to_char(effective_from, 'YYYY-MM-DD'), ''), COALESCE(to_char(revalidation_due, 'YYYY-MM-DD'), ''), group_npi
  FROM departed_program_enrollments
 WHERE practice_id = $1 AND staff_id = $2 AND payer_id = $3
 ORDER BY membership_ended_at DESC`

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
	return scanEnrollments(ctx, tx, selectEnrollments, practiceID, staffID)
}

func scanEnrollments(ctx context.Context, tx *sql.Tx, query string, args ...any) ([]Enrollment, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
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
	day, err := practicetimezone.Today(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("programenrollment: timezone: %w", err)
	}
	return string(day), nil
}
