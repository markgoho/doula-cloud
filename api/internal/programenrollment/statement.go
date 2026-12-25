package programenrollment

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/payerrates"
)

// expiresOn is the day a payer stops taking a Certification Statement signed on
// signedOn: one year on, and February 28 for one signed on February 29.
func expiresOn(signedOn string) string {
	t, err := time.Parse(dateLayout, signedOn)
	if err != nil {
		return ""
	}
	expires := t.AddDate(payerrates.CertificationYears, 0, 0)
	if expires.Day() != t.Day() {
		expires = expires.AddDate(0, 0, -1)
	}
	return expires.Format(dateLayout)
}

// DueOn is the last day a Certification Statement signed on signedOn is
// current: the day before it expires, as the reminders and the Overview work
// it out in SQL.
func DueOn(signedOn string) string {
	expires, err := time.Parse(dateLayout, expiresOn(signedOn))
	if err != nil {
		return ""
	}
	return expires.AddDate(0, 0, -1).Format(dateLayout)
}

// statementDates is every date one provider signed a statement, newest first.
type statementDates []string

func (d statementDates) covers(day string) bool {
	return slices.ContainsFunc(d, func(signedOn string) bool { return signedOn <= day && day <= DueOn(signedOn) })
}

func (d statementDates) certification() Certification {
	if len(d) == 0 {
		return Certification{Dates: []string{}}
	}
	return Certification{SignedOn: d[0], DueOn: DueOn(d[0]), Dates: d}
}

// statementFile is the statements a Practice has on file: each doula's by
// Staff id, and each group's by the NPI it was signed for.
type statementFile struct {
	doula, group map[string]statementDates
}

func loadStatements(ctx context.Context, tx *sql.Tx, practiceID string) (statementFile, error) {
	file := statementFile{doula: map[string]statementDates{}, group: map[string]statementDates{}}
	rows, err := tx.QueryContext(ctx,
		`SELECT COALESCE(pm.staff_id::text, ''), COALESCE(cs.group_npi, ''), to_char(cs.signed_on, 'YYYY-MM-DD')
		   FROM certification_statements cs LEFT JOIN practice_memberships pm ON pm.id = cs.membership_id
		  WHERE cs.practice_id = $1
		  ORDER BY cs.signed_on DESC`, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return file, fmt.Errorf("programenrollment: list statements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var staffID, groupNPI, signedOn string
		if err := rows.Scan(&staffID, &groupNPI, &signedOn); err != nil {
			// coverage:ignore reason: plain columns always scan
			return file, fmt.Errorf("programenrollment: scan statement: %w", err)
		}
		if groupNPI != "" {
			file.group[groupNPI] = append(file.group[groupNPI], signedOn)
		} else {
			file.doula[staffID] = append(file.doula[staffID], signedOn)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return file, fmt.Errorf("programenrollment: iterate statements: %w", err)
	}
	return file, nil
}

// signer is whose statement a Reason is about: the codes it is given, how it
// is named and where its dates are entered.
type signer struct {
	missing, expired, gap string
	lead, enterIn         string
}

var (
	doulaSigner = signer{missing: ReasonNoCertification, expired: ReasonCertificationExpired, gap: ReasonCertificationGap,
		enterIn: "Program enrollments"}
	groupSigner = signer{missing: ReasonGroupNoCertification, expired: ReasonGroupExpired, gap: ReasonGroupGap,
		lead: "Your group: ", enterIn: "Claims in Settings"}
)

// OfGroup says a Reason is about the group's own statement and not one
// doula's.
func (r Reason) OfGroup() bool {
	return r.Code == ReasonGroupNoCertification || r.Code == ReasonGroupExpired || r.IsGap() && r.Code != ReasonCertificationGap
}

// IsGap says a Reason is about the date of service and not the day of sending.
func (r Reason) IsGap() bool { return r.Code == ReasonCertificationGap || r.Code == ReasonGroupGap }

// currentReason is what a missing or lapsed statement stops on the day a
// transaction is sent.
func (s signer) currentReason(dates statementDates, sentOn string) []Reason {
	switch {
	case len(dates) == 0:
		return []Reason{{Code: s.missing, Text: s.lead + "No Certification Statement on file. Enter the date signed in " + s.enterIn}}
	case !dates.covers(sentOn):
		return []Reason{{Code: s.expired, Text: s.lead + "Certification Statement expired " + friendly(expiresOn(dates[0])) +
			". Sign a new one and enter its date in " + s.enterIn}}
	}
	return nil
}

// gapReason is what a date of service no statement covers stops: one between
// two statements, or before the first.
func (s signer) gapReason(dates statementDates, on string) []Reason {
	if len(dates) == 0 || dates.covers(on) {
		return nil
	}
	return []Reason{{Code: s.gap, Text: s.lead + "No Certification Statement covers " + friendly(on) + ". Enter the date of an earlier one in " +
		s.enterIn + ", or sign one with an “As of” date on or before that day"}}
}

// statementReasons is what the statements of the doula and, where the Practice
// bills as a group, of the group stop. An empty on is a transaction with no
// date of service to judge. A doula who has left has no date on file here and
// is not judged; the group still is.
func statementReasons(p payerrates.Payer, in facts, on, sentOn string) []Reason {
	rule := p.CertificationStatement
	if rule == nil {
		return nil
	}
	judge := func(s signer, dates statementDates) []Reason {
		out := s.currentReason(dates, sentOn)
		if rule.ServiceDate != nil && on != "" && on != sentOn {
			out = append(out, s.gapReason(dates, on)...)
		}
		return out
	}
	var out []Reason
	if !in.hasLeft {
		out = judge(doulaSigner, in.doula)
	}
	if in.biller.signsAsGroup() && rule.Group != nil {
		out = append(out, judge(groupSigner, in.group)...)
	}
	return out
}

// Sending is a transaction about care already billed. ServiceDate is empty
// where the payer is not asked to pay for the care again.
type Sending struct {
	StaffID, PayerID, ServiceDate, SentOn string
}

// StatementStops answers for a resend, a withdrawal or a status check whether
// a Certification Statement stops it on the day it is sent.
func StatementStops(ctx context.Context, tx *sql.Tx, practiceID string, s Sending) (Reason, bool, error) {
	p, _ := payerrates.Must().Payer(s.PayerID)
	in := facts{}
	if err := tx.QueryRowContext(ctx,
		`SELECT NOT EXISTS (SELECT 1 FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2)`, practiceID, s.StaffID).Scan(&in.hasLeft); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reason{}, false, fmt.Errorf("programenrollment: read member: %w", err)
	}
	biller, file, err := billerAndStatements(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Reason{}, false, err
	}
	in.biller, in.doula, in.group = biller, file.doula[s.StaffID], file.group[biller.NPI]
	if reasons := statementReasons(p, in, s.ServiceDate, s.SentOn); len(reasons) > 0 {
		return reasons[0], true, nil
	}
	return Reason{}, false, nil
}

// CheckStops answers whether a lapsed Certification Statement stops an
// Eligibility check asked of a clearinghouse payer id on a day. The check
// names one provider, the billing provider, so the statement is the group's,
// or the individual doula's own. A Practice whose NPIs do not say yet which it
// is is not judged.
func CheckStops(ctx context.Context, tx *sql.Tx, practiceID, clearinghouseID, sentOn string) (string, error) {
	if !slices.ContainsFunc(payerrates.Must().Payers, func(p payerrates.Payer) bool {
		return p.Clearinghouse != nil && p.Clearinghouse.Eligibility == clearinghouseID &&
			p.CertificationStatement != nil && p.CertificationStatement.Eligibility != nil
	}) {
		return "", nil
	}
	b, file, err := billerAndStatements(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", err
	}
	var reasons []Reason
	lead := ""
	switch {
	case b.signsAsGroup():
		reasons = groupSigner.currentReason(file.group[b.NPI], sentOn)
	case b.BillsAs == BillsAsIndividual:
		lead, reasons = b.Name+": ", doulaSigner.currentReason(file.doula[b.staffID], sentOn)
	}
	if len(reasons) == 0 {
		return "", nil
	}
	return lead + reasons[0].Text, nil
}

// ReadBiller reads who the Practice's Claims name as the billing provider.
func ReadBiller(ctx context.Context, tx *sql.Tx, practiceID string) (Biller, error) {
	var onFile bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
		                 WHERE pm.practice_id = $1 AND COALESCE(s.npi, '') <> '')
		     OR EXISTS (SELECT 1 FROM claim_lines WHERE practice_id = $1 AND rendering_npi IS NOT NULL)`, practiceID).Scan(&onFile); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Biller{}, fmt.Errorf("programenrollment: read NPIs: %w", err)
	}
	return loadBiller(ctx, tx, practiceID, onFile)
}

func billerAndStatements(ctx context.Context, tx *sql.Tx, practiceID string) (Biller, statementFile, error) {
	biller, err := ReadBiller(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return biller, statementFile{}, err
	}
	file, err := loadStatements(ctx, tx, practiceID)
	return biller, file, err
}
