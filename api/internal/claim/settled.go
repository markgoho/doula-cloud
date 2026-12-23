package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"slices"

	"doula-cloud/api/internal/payerrates"
)

// Comparison is how what a payer settled on a line stands against what the
// rates file expected.
type Comparison string

// The four answers. CannotTell is the line whose charge is no more than the
// expected amount and was paid whole: a payer pays the lower of the two, so a
// higher rate would look the same. It is also a line with no expected amount.
const (
	AsExpected Comparison = "as_expected"
	PaidLess   Comparison = "paid_less"
	PaidMore   Comparison = "paid_more"
	CannotTell Comparison = "cannot_tell"
)

// LinePaid is what the payer settled on one line of a Claim (#3703).
type LinePaid struct {
	PaidCents *int64 `json:"paidCents,omitempty"`
	// ClientCents is what the payer left to the Client.
	ClientCents     int64      `json:"clientCents,omitzero"`
	Compared        Comparison `json:"compared,omitempty"`
	DifferenceCents int64      `json:"differenceCents,omitzero"`
	// AtLeast is a line paid its whole charge: the payer's rate is that much
	// higher than expected, or more.
	AtLeast bool `json:"atLeast,omitzero"`
	// Reasons are the payer's codes in plain words, empty where the Claim's own
	// standing already says the one there is.
	Reasons []string `json:"reasons"`
}

// settled is one line's money, from the payer and from the rates file.
type settled struct {
	expected, charge *int
	paid, patient    int64
	allowed          *int64
}

func (s settled) compare() (compared Comparison, difference int64, atLeast bool) {
	settledCents := s.paid + s.patient
	isCapped := s.charge != nil && settledCents > 0 && settledCents == int64(*s.charge)
	if isCapped && s.allowed != nil && *s.allowed > settledCents {
		settledCents, isCapped = *s.allowed, false
	}
	if s.expected == nil || (isCapped && settledCents <= int64(*s.expected)) {
		return CannotTell, 0, false
	}
	switch difference = settledCents - int64(*s.expected); {
	case difference > 0:
		return PaidMore, difference, isCapped
	case difference < 0:
		return PaidLess, -difference, false
	}
	return AsExpected, 0, false
}

// attachPaid gives each line of a sent version what the payer settled on it. A
// payment the payer took back is the Claim's standing to say, not a line's.
func (v *View) attachPaid(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx,
		`SELECT line_id, paid_cents, allowed_cents, patient_cents, adjustments, remark_codes
		   FROM claim_line_settlements WHERE version_id = $1 AND status_code <> '`+reversalStatus+`'`, v.VersionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	defer func() { _ = rows.Close() }()
	file := payerrates.Must()
	for rows.Next() {
		var lineID string
		var money settled
		var adjustments, remarks []byte
		if err := rows.Scan(&lineID, &money.paid, &money.allowed, &money.patient, &adjustments, &remarks); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return wrap(err)
		}
		var said returned
		if err := appendCodes(&said, adjustments, remarks); err != nil {
			// coverage:ignore reason: the columns are written by this package as JSON arrays
			return err
		}
		at := slices.IndexFunc(v.Lines, func(l Line) bool { return l.LineID == lineID })
		money.expected, money.charge = v.Lines[at].ExpectedCents, v.Lines[at].ChargeCents
		paid := &LinePaid{PaidCents: &money.paid, ClientCents: money.patient, Reasons: []string{}}
		paid.Compared, paid.DifferenceCents, paid.AtLeast = money.compare()
		if reason := reasonFor(file, said); reason != "" && len(v.Lines) > 1 && paid.Compared != AsExpected {
			paid.Reasons = append(paid.Reasons, reason)
		}
		v.Lines[at].Paid = paid
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return wrap(rows.Err())
}

// settlement is a settled line of any Practice, with no id on it.
type settlement struct {
	settled
	claim, practice                       int64
	payerID, serviceID, procedure, region string
	codes                                 []string
	receivedOn                            string
}

func loadSettlements(ctx context.Context, tx *sql.Tx, since any) ([]settlement, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT claim_number, practice_number, payer_id, service_id, procedure_code, region, expected_cents, charge_cents,
		        paid_cents, allowed_cents, patient_cents, codes, received_on::text
		   FROM claim_settlements_to_compare($1)`, since)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var all []settlement
	for rows.Next() {
		var s settlement
		var codes []byte
		if err := rows.Scan(&s.claim, &s.practice, &s.payerID, &s.serviceID, &s.procedure, &s.region, &s.expected, &s.charge,
			&s.paid, &s.allowed, &s.patient, &codes, &s.receivedOn); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		if err := json.Unmarshal(codes, &s.codes); err != nil {
			// coverage:ignore reason: the function builds the column as a JSON array of strings
			return nil, wrap(err)
		}
		all = append(all, s)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return all, wrap(rows.Err())
}
