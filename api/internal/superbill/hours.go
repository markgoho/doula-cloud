package superbill

import (
	"context"
	"database/sql"
	"net/http"
	"slices"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/visithours"
)

// MsgHoursNotRecorded is the refusal to issue a Superbill that would print
// hours while one of its postpartum lines has none.
const MsgHoursNotRecorded = "The hours cannot be included while a postpartum line has none."

// Why a postpartum line has no hours.
const (
	gapNoLength      = "No length recorded for this Visit"
	gapNoVisit       = "Not from a Visit, so no hours"
	gapNotPostpartum = "This Visit is not postpartum care on the record"
)

const (
	hoursHeading     = "Hours"
	hoursGivenLabel  = "Hours given"
	contractRate     = "Contract rate"
	visitLengthLabel = "Length of visit"
	birthDateLabel   = "Date of the birth"
	rateIsNoCharge   = "The Contract rate is not a charge. Each charge is on its own line under Services."
)

// HoursView is the hours a Superbill's postpartum lines give, in the words
// the document prints. Terms is empty while there is a Gap, so no total
// leaves a Visit out.
type HoursView struct {
	Terms []carehours.Term `json:"terms"`
	// HasRate is whether the Contract's hourly rate is printed with them.
	HasRate bool       `json:"hasRate"`
	Gaps    []HoursGap `json:"gaps"`
}

// HoursGap is a postpartum line with no hours, and why. Line counts from zero.
type HoursGap struct {
	Line    int     `json:"line"`
	VisitID *string `json:"visitId,omitempty"`
	Detail  string  `json:"detail"`
}

type hourlyRates struct {
	HourlyCents          *int64
	OvernightHourlyCents *int64
}

// visitLength is how long a line's Visit was. overnight is nil where the
// Contract does not tell daytime from overnight.
type visitLength struct {
	minutes   *int64
	overnight *bool
}

func (l visitLength) words() string { return withKind(carehours.Length(*l.minutes), l.overnight) }

func withKind(words string, overnight *bool) string {
	switch {
	case overnight == nil:
		return words
	case *overnight:
		return words + " overnight"
	default:
		return words + ", daytime"
	}
}

// hoursTerms adds up lengths, daytime apart from overnight, and states the
// rate of each kind there is.
func hoursTerms(lengths []visitLength, rates hourlyRates) []carehours.Term {
	var given, rate []string
	for _, kind := range []struct{ overnight *bool }{{nil}, {new(false)}, {new(true)}} {
		var minutes int64
		for _, l := range lengths {
			if l.minutes != nil && sameKind(l.overnight, kind.overnight) {
				minutes += *l.minutes
			}
		}
		if minutes == 0 {
			continue
		}
		given = append(given, withKind(carehours.Length(minutes), kind.overnight))
		cents := rates.HourlyCents
		if kind.overnight != nil && *kind.overnight {
			cents = rates.OvernightHourlyCents
		}
		if cents != nil {
			rate = append(rate, withKind(money.Dollars(*cents)+" an hour", kind.overnight))
		}
	}
	terms := []carehours.Term{}
	if len(given) > 0 {
		terms = append(terms, carehours.Term{Label: hoursGivenLabel, Value: strings.Join(given, "; ")})
	}
	if len(rate) > 0 {
		terms = append(terms, carehours.Term{Label: contractRate, Value: strings.Join(rate, "; ")})
	}
	return terms
}

func sameKind(a, b *bool) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func (f Frozen) hoursTerms() []carehours.Term {
	lengths := make([]visitLength, len(f.Lines))
	for i, l := range f.Lines {
		lengths[i] = visitLength{l.VisitMinutes, l.VisitOvernight}
	}
	return hoursTerms(lengths, f.Rates)
}

type careLine struct {
	visitID     *string
	serviceType ServiceType
}

func hasPostpartumLine(lines []LineRequest) bool {
	return slices.ContainsFunc(lines, func(l LineRequest) bool { return l.ServiceType == Postpartum })
}

// postpartumCare is what a draft could print about its postpartum lines.
// lengths has one entry for each line of the draft.
type postpartumCare struct {
	hasLine   bool
	lengths   []visitLength
	gaps      []HoursGap
	rates     hourlyRates
	birthDate *string
}

func (p postpartumCare) view() HoursView {
	v := HoursView{Terms: []carehours.Term{}, HasRate: p.rates.HourlyCents != nil, Gaps: p.gaps}
	if len(p.gaps) == 0 {
		v.Terms = hoursTerms(p.lengths, p.rates)
	}
	return v
}

// prints is which of the two choices still stand: neither does without a
// postpartum line, nor the date without a live birth on the record.
func (p postpartumCare) prints(hours, birthDate bool) (printsHours, printsBirthDate bool) {
	return hours && p.hasLine, birthDate && p.hasLine && p.birthDate != nil
}

// readPostpartumCare reads the hours of a draft's postpartum lines from
// visithours, the one count, and the signed Contract's own hourly rate. The
// rate is left out wherever the Contract's price would be refused as not this
// Client's to pay or not what this money was paid on.
func readPostpartumCare(ctx context.Context, tx *sql.Tx, engagementID, priceRefusal string, lines []careLine) (postpartumCare, error) {
	care := postpartumCare{lengths: make([]visitLength, len(lines)), gaps: []HoursGap{}}
	var rates hourlyRates
	if err := tx.QueryRowContext(ctx,
		`SELECT CASE WHEN e.birth_outcome = 'live_birth' THEN e.pregnancy_ended_on END::text, c.hourly_cents, c.overnight_hourly_cents
		   FROM engagements e LEFT JOIN contracts c ON c.engagement_id = e.id AND c.status = 'signed'
		  WHERE e.id = $1`, engagementID,
	).Scan(&care.birthDate, &rates.HourlyCents, &rates.OvernightHourlyCents); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return care, wrap(err)
	}
	if priceRefusal == "" || priceRefusal == MsgPaidPastPrice {
		care.rates = rates
	}
	worked, err := visithours.Worked(ctx, tx, engagementID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return care, wrap(err)
	}
	used := map[string]visithours.Visit{}
	for _, v := range worked.Used {
		used[v.ID] = v
	}
	noLength := map[string]bool{}
	for _, v := range worked.Missing {
		noLength[v.ID] = true
	}
	for i, l := range lines {
		if l.serviceType != Postpartum {
			continue
		}
		care.hasLine = true
		if l.visitID == nil {
			care.gaps = append(care.gaps, HoursGap{Line: i, Detail: gapNoVisit})
			continue
		}
		v, ok := used[*l.visitID]
		switch {
		case ok:
			care.lengths[i].minutes = &v.Minutes
			if worked.TellsOvernight {
				care.lengths[i].overnight = new(v.Kind == carehours.Overnight)
			}
		case noLength[*l.visitID]:
			care.gaps = append(care.gaps, HoursGap{Line: i, VisitID: l.visitID, Detail: gapNoLength})
		default:
			care.gaps = append(care.gaps, HoursGap{Line: i, VisitID: l.visitID, Detail: gapNotPostpartum})
		}
	}
	return care, nil
}

// extras is what an issue prints only because someone chose it. lengths is
// nil where the hours are not printed.
type extras struct {
	price     *ContractPrice
	lengths   []visitLength
	rates     hourlyRates
	birthDate *string
}

// readExtras resolves a draft's choices as it is issued, writing the refusal
// itself where one cannot be printed.
func readExtras(ctx context.Context, w http.ResponseWriter, tx *sql.Tx, engagementID, superbillID string, lines []issuableLine, paidCents int64) (extras, bool) {
	var chosen extras
	var price, hours, birthDate bool
	if err := tx.QueryRowContext(ctx,
		`SELECT include_contract_price, include_hours, include_birth_date FROM superbills WHERE id = $1`, superbillID,
	).Scan(&price, &hours, &birthDate); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return chosen, false
	}
	var ok bool
	if chosen.price, ok = chosenContractPrice(ctx, w, tx, engagementID, price, paidCents); !ok {
		return chosen, false
	}
	_, priceRefusal, err := contractPrice(ctx, tx, engagementID, paidCents)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return chosen, false
	}
	careLines := make([]careLine, len(lines))
	for i, l := range lines {
		careLines[i] = careLine{l.visitID, l.serviceType}
	}
	care, err := readPostpartumCare(ctx, tx, engagementID, priceRefusal, careLines)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return chosen, false
	}
	hours, birthDate = care.prints(hours, birthDate)
	if hours && len(care.gaps) > 0 {
		refuse(w, MsgHoursNotRecorded, lineKey(care.gaps[0].Line, "visitId"), care.gaps[0].Detail)
		return chosen, false
	}
	if hours {
		chosen.lengths, chosen.rates = care.lengths, care.rates
	}
	if birthDate {
		chosen.birthDate = care.birthDate
	}
	return chosen, true
}

// freezeLengths copies each postpartum line's length onto it, while the
// Superbill is still a draft.
func freezeLengths(ctx context.Context, tx *sql.Tx, superbillID string, lengths []visitLength) error {
	for i, l := range lengths {
		if l.minutes == nil {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE superbill_lines SET visit_minutes = $3, visit_overnight = $4 WHERE superbill_id = $1 AND position = $2`,
			superbillID, i, *l.minutes, l.overnight); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return nil
}
