// Package payerenrollment is a Practice's enrollment with the payers it bills
// (#3469, spec #3461): an Owner or Admin picks a payer, DoulaCloud fills the
// request from the Practice's billing details and sends it through the
// clearinghouse port, and the clearinghouse's enrollment webhooks keep each
// row's status true.
//
// There is one row per Practice, payer and transaction type, however many
// doulas the Practice has. The clearinghouse has no idempotency key for an
// enrollment, so one is made in two requests (#3859): Start drafts it there and
// commits its id, and Send sends the draft. A draft whose id is lost is never
// sent, so the payer never gets two. A rejected or canceled row stays as
// history; Send again is a new request and a new row.
//
// The clearinghouse keeps one provider record per NPI and EIN. It is marked
// with the Practice that registered it, and no other Practice may use it.
package payerenrollment

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/practicetimezone"
)

// TransactionTypes are the transactions a Payer enrollment covers, one row
// each (DECISIONS item 4 of #3461).
var TransactionTypes = []string{
	clearinghouse.TransactionEligibility,
	clearinghouse.TransactionClaimStatus,
	clearinghouse.TransactionClaims,
	clearinghouse.TransactionRemittance,
}

// TransactionType is a transaction a Payer enrollment covers, spelled as
// clearinghouse's Transaction constants spell it.
type TransactionType string

// The four transaction types, one for each of TransactionTypes.
const (
	TransactionEligibility TransactionType = "eligibility"
	TransactionClaimStatus TransactionType = "claim_status"
	TransactionClaims      TransactionType = "claims"
	TransactionRemittance  TransactionType = "remittance"
)

// WaitingOn says whom an enrollment waits on.
type WaitingOn string

// The three parties an enrollment can wait on.
const (
	WaitingOnYou           WaitingOn = "you"
	WaitingOnClearinghouse WaitingOn = "clearinghouse"
	WaitingOnPayer         WaitingOn = "payer"
)

// Row is one enrollment as Billing setup reads it.
type Row struct {
	ID              string                         `json:"id"`
	TransactionType TransactionType                `json:"transactionType"`
	Status          clearinghouse.EnrollmentStatus `json:"status"`
	// WaitingOn is whom the enrollment waits on; absent when it waits on no
	// one.
	WaitingOn WaitingOn `json:"waitingOn,omitempty"`
	// Since is when the enrollment reached this status (RFC 3339).
	Since string `json:"since"`
	// Note is the clearinghouse's explanation, which for a rejection is the
	// reason and the fix.
	Note string `json:"note"`
	// CanSendAgain is true for a rejected or canceled row with no open
	// request for the same payer and transaction type, where the payer needs
	// an enrollment for it.
	CanSendAgain bool `json:"canSendAgain"`
}

// Need is whether the payer needs an enrollment for one transaction type.
type Need struct {
	TransactionType TransactionType    `json:"transactionType"`
	Support         payerrates.Support `json:"support"`
}

// PayerView is one payer the Practice can enroll with, what it needs and what
// the Practice has asked.
type PayerView struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Needs       []Need `json:"needs"`
	Enrollments []Row  `json:"enrollments"`
}

// Overview is what Billing setup reads.
type Overview struct {
	// Missing names the billing details a request needs and the Practice has
	// not stated, in plain words. Nothing is sent while any is missing.
	Missing []string `json:"missing"`
	// NPICheck is the public NPI registry's last answer about the Practice's
	// NPI while it holds an enrollment back; absent when nothing does.
	NPICheck *NPICheck   `json:"npiCheck,omitempty"`
	Payers   []PayerView `json:"payers"`
}

func waitingOn(status clearinghouse.EnrollmentStatus) WaitingOn {
	//nolint:exhaustive // only the three statuses that wait on someone name a party
	switch status {
	case clearinghouse.EnrollmentProviderAction:
		return WaitingOnYou
	case clearinghouse.EnrollmentClearinghouseAction:
		return WaitingOnClearinghouse
	case clearinghouse.EnrollmentProvisioning:
		return WaitingOnPayer
	}
	return ""
}

func isClosed(status clearinghouse.EnrollmentStatus) bool {
	return status == clearinghouse.EnrollmentRejected || status == clearinghouse.EnrollmentCanceled
}

// enrollable lists the payers a Practice can ask to enroll with: the ones the
// rates file knows a clearinghouse id for.
func enrollable() []payerrates.Payer {
	var out []payerrates.Payer
	for _, p := range payerrates.Must().Payers {
		if p.Clearinghouse != nil {
			out = append(out, p)
		}
	}
	return out
}

func enrollablePayer(id string) (payerrates.Payer, bool) {
	for _, p := range enrollable() {
		if p.ID == id {
			return p, true
		}
	}
	return payerrates.Payer{}, false
}

// clearinghousePayerID is the id the clearinghouse knows the payer by for one
// transaction type. The rates file holds an eligibility id and a claims id;
// claim status and remittance ride the claims id.
func clearinghousePayerID(p payerrates.Payer, transactionType string) string {
	if transactionType == clearinghouse.TransactionEligibility {
		return p.Clearinghouse.Eligibility
	}
	return p.Clearinghouse.Claims
}

func supportOf(p payerrates.Payer, transactionType string) payerrates.Support {
	support := p.Clearinghouse.TransactionSupport
	switch transactionType {
	case clearinghouse.TransactionEligibility:
		return support.EligibilityCheck
	case clearinghouse.TransactionClaimStatus:
		return support.ClaimStatus
	case clearinghouse.TransactionClaims:
		return support.ProfessionalClaimSubmission
	default:
		return support.ClaimPayment
	}
}

// NoLongerNeeded reports whether the payer is known to need no enrollment for
// the transaction type, so one it rejected asks for nothing.
func NoLongerNeeded(payerID, transactionType string) bool {
	p, ok := enrollablePayer(payerID)
	return ok && !supportOf(p, transactionType).NeedsEnrollment()
}

func needsOf(p payerrates.Payer) []Need {
	needs := make([]Need, 0, len(TransactionTypes))
	for _, kind := range TransactionTypes {
		support := supportOf(p, kind)
		if support.NeedsEnrollment() {
			support = payerrates.EnrollmentRequired
		}
		needs = append(needs, Need{TransactionType: TransactionType(kind), Support: support})
	}
	return needs
}

func neededTypes(p payerrates.Payer) []string {
	return slices.DeleteFunc(slices.Clone(TransactionTypes), func(kind string) bool { return !supportOf(p, kind).NeedsEnrollment() })
}

// Missing names the billing details a Payer enrollment needs and the Practice
// has not stated. The port carries no taxonomy code, so none is asked for.
func Missing(d practicebilling.Details) []string {
	var missing []string
	add := func(blank bool, name string) {
		if blank {
			missing = append(missing, name)
		}
	}
	add(strings.TrimSpace(d.BillingName) == "", "billing name")
	add(strings.TrimSpace(d.NPI) == "", "NPI")
	add(strings.TrimSpace(d.EIN) == "", "EIN")
	noAddress := strings.TrimSpace(d.AddressLine1) == "" || strings.TrimSpace(d.AddressLocality) == "" ||
		strings.TrimSpace(d.AddressRegion) == "" || strings.TrimSpace(d.AddressPostalCode) == ""
	add(noAddress, "billing address")
	add(!noAddress && !isFullZIP(d.AddressPostalCode), "nine-digit ZIP code")
	add(strings.TrimSpace(d.Phone) == "", "phone number")
	return missing
}

var placeholderZIPEnds = []string{"0000", "9999"}

var fullZIP = regexp.MustCompile(`^\d{5}-?(\d{4})$`)

func isFullZIP(postalCode string) bool {
	parts := fullZIP.FindStringSubmatch(strings.TrimSpace(postalCode))
	return parts != nil && !slices.Contains(placeholderZIPEnds, parts[1])
}

// LiveOn reports whether the Practice has a live enrollment with the payer
// (a rates-file payer id) for the transaction type (one of the
// clearinghouse.Transaction* kinds) on date, a "2006-01-02" calendar date.
//
// It is derived on every read from the mirrored status and never stored. The
// date is the day the thing is done, not a date of service: an eligibility
// check asks it with today, and a claim asks it with the day it is sent, so a
// Visit from before the Practice enrolled can still be billed once it is. An
// enrollment is live from the day it went live until the day it ended.
func LiveOn(ctx context.Context, tx *sql.Tx, practiceID, payerID, transactionType, date string) (bool, error) {
	var live bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (
		   SELECT 1 FROM payer_enrollments
		    WHERE practice_id = $1 AND payer_id = $2 AND transaction_type = $3
		      AND live_from IS NOT NULL AND live_from <= $4::date
		      AND (ended_on IS NULL OR $4::date < ended_on))`,
		practiceID, payerID, transactionType, date).Scan(&live)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("payerenrollment: live on %s: %w", date, err)
	}
	return live, nil
}

// ReadyOn reports whether nothing about enrollment holds a transaction with the
// payer back on date: the payer needs no enrollment for it, or the Practice's
// is live (LiveOn).
func ReadyOn(ctx context.Context, tx *sql.Tx, practiceID string, payer payerrates.Payer, transactionType, date string) (bool, error) {
	if payer.Clearinghouse != nil && supportOf(payer, transactionType) == payerrates.Supported {
		return true, nil
	}
	return LiveOn(ctx, tx, practiceID, payer.ID, transactionType, date)
}

// practiceToday is the Practice's calendar day, the one a Claim reads
// liveness on, so an enrollment that goes live in the Practice's evening is
// live that same Practice day.
func practiceToday(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	day, err := practicetimezone.Today(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("payerenrollment: practice day: %w", err)
	}
	return string(day), nil
}

const selectRows = `
SELECT id, payer_id, transaction_type, status, status_since, note
  FROM payer_enrollments
 WHERE practice_id = $1
 ORDER BY requested_at, transaction_type, id`

// Read answers Billing setup's Payer enrollments section.
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Overview, error) {
	details, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Overview{}, fmt.Errorf("payerenrollment: read billing details: %w", err)
	}
	out := Overview{Missing: Missing(details), Payers: []PayerView{}}
	if out.Missing == nil {
		out.Missing = []string{}
	}
	if out.NPICheck, err = holdingCheck(ctx, tx, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Overview{}, err
	}
	rows, err := tx.QueryContext(ctx, selectRows, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Overview{}, fmt.Errorf("payerenrollment: read rows: %w", err)
	}
	defer func() { _ = rows.Close() }()
	type stored struct {
		payerID string
		row     Row
	}
	var all []stored
	open := map[string]bool{}
	for rows.Next() {
		var (
			s     stored
			since time.Time
		)
		if err := rows.Scan(&s.row.ID, &s.payerID, &s.row.TransactionType, &s.row.Status, &since, &s.row.Note); err != nil {
			// coverage:ignore reason: plain columns always scan
			return Overview{}, fmt.Errorf("payerenrollment: scan row: %w", err)
		}
		s.row.Since = since.UTC().Format(time.RFC3339)
		s.row.WaitingOn = waitingOn(s.row.Status)
		if !isClosed(s.row.Status) {
			open[s.payerID+"|"+string(s.row.TransactionType)] = true
		}
		all = append(all, s)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return Overview{}, fmt.Errorf("payerenrollment: iterate rows: %w", err)
	}
	for _, p := range enrollable() {
		view := PayerView{ID: p.ID, Name: p.Name, Needs: needsOf(p), Enrollments: []Row{}}
		for _, kind := range TransactionTypes {
			var shown *Row
			for _, s := range all {
				if s.payerID == p.ID && s.row.TransactionType == TransactionType(kind) && (shown == nil || !isClosed(s.row.Status) || isClosed(shown.Status)) {
					r := s.row
					shown = &r
				}
			}
			if shown != nil {
				shown.CanSendAgain = isClosed(shown.Status) && !open[p.ID+"|"+kind] && supportOf(p, kind).NeedsEnrollment()
				view.Enrollments = append(view.Enrollments, *shown)
			}
		}
		out.Payers = append(out.Payers, view)
	}
	return out, nil
}
