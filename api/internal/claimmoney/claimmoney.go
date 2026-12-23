// Package claimmoney is what payers paid the Practice, read for its money
// views (#3477, spec #3461): each remittance's deposit with the Claims it
// paid, labeled by the payer that sent it, and each payment a person entered
// from a paper remittance (#4274). It only reads. A payer's money is
// never an Invoice's payment and never passes through Stripe, so a partial
// payment of a Claim changes no Invoice.
package claimmoney

import (
	"context"
	"database/sql"
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

const (
	pageSize     = 25
	dayLayout    = "2006-01-02"
	unnamedPayer = "Payer not named"

	// StatePaid is a Claim whose payments so far cover what was expected.
	StatePaid State = "paid"
	// StatePaidInPart is a Claim whose payments so far fall short of it.
	StatePaidInPart State = "paid_in_part"
	// StateReversed is a payment that took money back.
	StateReversed State = "reversed"

	paramPaidFrom = "paidFrom"
	paramPaidTo   = "paidTo"

	msgDaysNotShown = "The days could not be shown."
	msgEnterFromDay = "Enter a From day"
	msgEnterToDay   = "Enter a To day"
	msgToBeforeFrom = "Choose a To day that is the same as the From day or later."
	msgCursor       = "The cursor is not one this list gave."
)

// State is what a deposit's payment did to its Claim.
type State string

// DepositClaim is one Claim a deposit paid.
type DepositClaim struct {
	ClaimID       string `json:"claimId"`
	EngagementID  string `json:"engagementId"`
	ClientName    string `json:"clientName"`
	ServiceOn     string `json:"serviceOn"`
	PaidCents     int64  `json:"paidCents"`
	ExpectedCents int64  `json:"expectedCents"`
	State         State  `json:"state"`
}

// Deposit is one remittance's payment: the trace number a bank statement
// shows, the payer, the day, the total and the Claims it paid. One entered from
// paper has no trace number, and FromPaper says who entered it.
type Deposit struct {
	ID          string         `json:"id"`
	TraceNumber string         `json:"traceNumber,omitempty"`
	FromPaper   *PaperEntry    `json:"fromPaper,omitempty"`
	PayerName   string         `json:"payerName"`
	PaidOn      string         `json:"paidOn"`
	TotalCents  int64          `json:"totalCents"`
	Claims      []DepositClaim `json:"claims"`
}

// PaperEntry is who entered a payment from a paper remittance, and when.
type PaperEntry struct {
	EnteredByName string `json:"enteredByName"`
	EnteredOn     string `json:"enteredOn"`
}

// PayerTotal is what one payer paid in the period. PaperCents is the part of it
// entered from paper.
type PayerTotal struct {
	PayerName  string `json:"payerName"`
	TotalCents int64  `json:"totalCents"`
	PaperCents int64  `json:"paperCents,omitzero"`
	ClaimCount int    `json:"claimCount"`
}

// Response is a page of deposits, newest first, with the whole period's
// totals: a figure that shrank as the reader paged would misreport the book.
type Response struct {
	Deposits     []Deposit    `json:"items"`
	NextCursor   *string      `json:"nextCursor,omitempty"`
	HasMore      bool         `json:"hasMore"`
	TotalCents   int64        `json:"totalCents"`
	DepositCount int          `json:"depositCount"`
	Payers       []PayerTotal `json:"payers"`
}

type period struct {
	from, to sql.NullString
}

// parsePeriod reads the two days, both or neither. Days that are not a range
// come back as details under the parameter at fault. A day still to come is
// a day like any other: a remittance can be dated ahead of its arrival.
func parsePeriod(from, to string) (period, map[string]string) {
	if from == "" && to == "" {
		return period{}, nil
	}
	details := map[string]string{}
	f, errFrom := time.Parse(dayLayout, from)
	if errFrom != nil {
		details[paramPaidFrom] = msgEnterFromDay
	}
	t, errTo := time.Parse(dayLayout, to)
	switch {
	case errTo != nil:
		details[paramPaidTo] = msgEnterToDay
	case errFrom == nil && t.Before(f):
		details[paramPaidTo] = msgToBeforeFrom
	}
	if len(details) > 0 {
		return period{}, details
	}
	return period{from: sql.NullString{String: from, Valid: true}, to: sql.NullString{String: to, Valid: true}}, nil
}

type cursor struct{ day, id string }

func encodeCursor(c cursor) string {
	return base64.RawURLEncoding.EncodeToString([]byte(c.day + "|" + c.id))
}

func decodeCursor(raw string) (cursor, bool) {
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return cursor{}, false
	}
	day, id, ok := strings.Cut(string(b), "|")
	if _, perr := time.Parse(dayLayout, day); !ok || perr != nil || id == "" {
		return cursor{}, false
	}
	return cursor{day: day, id: id}, true
}

// PaymentDay is the calendar day a payment is dated: the day the payer paid,
// or, when the remittance named none, the day it arrived in the Practice's
// zone ($2).
const PaymentDay = `COALESCE(p.paid_on, (p.received_at AT TIME ZONE $2)::date)`

// payerLabel is the payer as the remittance spelled it. It is kept as it
// arrived, and is shown only for a payment whose payer is not ours to name.
const payerLabel = `COALESCE(NULLIF(p.payer_name, ''), '` + unnamedPayer + `')`

// withPayer joins each payment to our name for the payer its Claim was filed
// to (pid.ours): the one payer the version's lines name, found in the rates
// file. It is null when the lines name two payers, or one the file does not
// hold, and the remittance's own spelling stands then.
var withPayer = sync.OnceValue(func() string {
	var known []string
	for _, payer := range payerrates.Must().Payers {
		known = append(known, "('"+quote(payer.ID)+"', '"+quote(payer.Name)+"')")
	}
	return `
  LEFT JOIN LATERAL (SELECT v.name AS ours
                       FROM (SELECT CASE WHEN COUNT(DISTINCT l.payer_id) = 1 THEN MIN(l.payer_id) END AS id
                               FROM claim_lines l WHERE l.version_id = p.version_id) one
                       JOIN (VALUES ` + strings.Join(known, ", ") + `) v(id, name) ON v.id = one.id) pid ON true`
})

func quote(s string) string { return strings.ReplaceAll(s, "'", "''") }

// inPeriod is the period's test on a payment's day, with its bounds as $3, $4.
const inPeriod = `($3::date IS NULL OR (p.day >= $3::date AND p.day <= $4::date))`

// moves is the money in a payment. A zero payment is a denial, which is the
// Claim's own screen's to show; it is not a deposit.
const moves = `p.paid_cents <> 0 AND ` + inPeriod

// Handler reads the Practice's claim payments: GET with ?paidFrom=, ?paidTo=
// (both or neither, YYYY-MM-DD, both included, in the Practice's zone) and
// ?cursor=. Owner and Admin only, declared at the mount. Must be mounted
// behind staffauth.Middleware.
func Handler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		query := r.URL.Query()
		per, details := parsePeriod(query.Get(paramPaidFrom), query.Get(paramPaidTo))
		if details != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgDaysNotShown, details)
			return
		}
		var after *cursor
		if raw := query.Get("cursor"); raw != "" {
			cur, valid := decodeCursor(raw)
			if !valid {
				apierr.WriteError(w, msgCursor, http.StatusBadRequest)
				return
			}
			after = &cur
		}
		zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		resp, err := read(r.Context(), c.Tx, c.PracticeID, zone.String(), per, after)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, resp)
	})
}

func depositsQuery() string {
	return `
SELECT d.id, d.trace_number, d.day::text, d.payer, d.cents, COALESCE(s.name, $8), COALESCE((a.recorded_at AT TIME ZONE $2)::date::text, '')
  FROM (SELECT p.deposit AS id, p.trace_number, p.entry, MIN(p.day) AS day,
               CASE WHEN COUNT(*) = COUNT(pid.ours) AND COUNT(DISTINCT pid.ours) = 1 THEN MIN(pid.ours) ELSE MIN(` + payerLabel + `) END AS payer,
               SUM(p.paid_cents) AS cents
          FROM ` + payments + withPayer() + `
         WHERE ` + moves + `
         GROUP BY p.deposit, p.trace_number, p.entry
        HAVING $5::date IS NULL OR (MIN(p.day), p.deposit) < ($5::date, $6::text)
         ORDER BY MIN(p.day) DESC, p.deposit DESC
         LIMIT $7) d
  LEFT JOIN claim_payer_answers a ON a.id = d.entry
  LEFT JOIN staff s ON s.id = a.recorded_by AND s.deleted_at IS NULL
 ORDER BY d.day DESC, d.id DESC`
}

const totalsQuery = `
SELECT COALESCE(SUM(p.paid_cents), 0), COUNT(DISTINCT p.deposit) FROM ` + payments + ` WHERE ` + moves

func payersQuery() string {
	return `
SELECT COALESCE(pid.ours, ` + payerLabel + `), SUM(p.paid_cents), COALESCE(SUM(p.paid_cents) FILTER (WHERE p.entry IS NOT NULL), 0), COUNT(DISTINCT p.claim_id)
  FROM ` + payments + withPayer() + `
 WHERE ` + moves + `
 GROUP BY 1 ORDER BY 2 DESC, 1`
}

// claimsQuery lists a Claim's payments as they arrived. A reversal comes before
// the payment that replaces it when one remittance brought both.
const claimsQuery = `
SELECT p.deposit, p.claim_id, c.engagement_id, cl.given_name, cl.preferred_name, cl.family_name,
       COALESCE((SELECT MIN(l.service_date)::text FROM claim_lines l WHERE l.version_id = p.version_id), ''),
       p.paid_cents,
       COALESCE((SELECT SUM(l.expected_cents) FROM claim_lines l WHERE l.version_id = p.version_id), 0),
       p.so_far
  FROM (SELECT p.*, SUM(p.paid_cents) OVER (PARTITION BY p.version_id ORDER BY p.at, p.is_payment, p.id) AS so_far FROM ` + payments + `) p
  JOIN claims c ON c.id = p.claim_id
  JOIN engagements e ON e.id = c.engagement_id
  JOIN clients cl ON cl.id = e.client_id
 WHERE p.paid_cents <> 0 AND p.deposit = ANY($3)
 ORDER BY p.deposit, cl.family_name, cl.given_name, p.claim_id, p.at, p.is_payment, p.id`

func read(ctx context.Context, tx *sql.Tx, practiceID, zone string, per period, after *cursor) (Response, error) {
	var cutDay, cutID sql.NullString
	if after != nil {
		cutDay = sql.NullString{String: after.day, Valid: true}
		cutID = sql.NullString{String: after.id, Valid: true}
	}
	resp := Response{Deposits: []Deposit{}, Payers: []PayerTotal{}}
	rows, err := tx.QueryContext(ctx, depositsQuery(), practiceID, zone, per.from, per.to, cutDay, cutID, pageSize+1, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return resp, fmt.Errorf("claimmoney: deposits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	ids := []string{}
	for rows.Next() {
		var d Deposit
		var entry PaperEntry
		if err := rows.Scan(&d.ID, &d.TraceNumber, &d.PaidOn, &d.PayerName, &d.TotalCents, &entry.EnteredByName, &entry.EnteredOn); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return resp, fmt.Errorf("claimmoney: scan deposit: %w", err)
		}
		if entry.EnteredOn != "" {
			d.FromPaper = &entry
		}
		d.Claims = []DepositClaim{}
		resp.Deposits = append(resp.Deposits, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return resp, fmt.Errorf("claimmoney: deposits: %w", err)
	}
	if len(resp.Deposits) > pageSize {
		resp.Deposits, resp.HasMore = resp.Deposits[:pageSize], true
		last := resp.Deposits[pageSize-1]
		next := encodeCursor(cursor{day: last.PaidOn, id: last.ID})
		resp.NextCursor = &next
	}
	for _, d := range resp.Deposits {
		ids = append(ids, d.ID)
	}
	if err := attachClaims(ctx, tx, practiceID, zone, ids, resp.Deposits); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return resp, err
	}
	if err := tx.QueryRowContext(ctx, totalsQuery, practiceID, zone, per.from, per.to).Scan(&resp.TotalCents, &resp.DepositCount); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return resp, fmt.Errorf("claimmoney: totals: %w", err)
	}
	return resp, readPayers(ctx, tx, practiceID, zone, per, &resp)
}

func readPayers(ctx context.Context, tx *sql.Tx, practiceID, zone string, per period, resp *Response) error {
	rows, err := tx.QueryContext(ctx, payersQuery(), practiceID, zone, per.from, per.to)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimmoney: payers: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var p PayerTotal
		if err := rows.Scan(&p.PayerName, &p.TotalCents, &p.PaperCents, &p.ClaimCount); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("claimmoney: scan payer: %w", err)
		}
		resp.Payers = append(resp.Payers, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return fmt.Errorf("claimmoney: payers: %w", err)
	}
	return nil
}

func attachClaims(ctx context.Context, tx *sql.Tx, practiceID, zone string, ids []string, deposits []Deposit) error {
	if len(ids) == 0 {
		return nil
	}
	byID := map[string]*Deposit{}
	for i := range deposits {
		byID[deposits[i].ID] = &deposits[i]
	}
	rows, err := tx.QueryContext(ctx, claimsQuery, practiceID, zone, ids)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimmoney: claims: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, given string
		var preferred, family sql.NullString
		var c DepositClaim
		var versionPaid int64
		if err := rows.Scan(&id, &c.ClaimID, &c.EngagementID, &given, &preferred, &family, &c.ServiceOn, &c.PaidCents, &c.ExpectedCents, &versionPaid); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("claimmoney: scan claim: %w", err)
		}
		c.ClientName = personname.Full(given, preferred.String, family.String)
		c.State = stateOf(c.PaidCents, versionPaid, c.ExpectedCents)
		d := byID[id]
		d.Claims = append(d.Claims, c)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return fmt.Errorf("claimmoney: claims: %w", err)
	}
	return nil
}

// stateOf names what a payment did to its Claim: a negative one took money
// back, and otherwise the Claim is paid once everything paid on its version
// up to and including this payment covers what was expected, and paid in part
// until then.
func stateOf(paid, versionPaid, expected int64) State {
	switch {
	case paid < 0:
		return StateReversed
	case versionPaid >= expected:
		return StatePaid
	default:
		return StatePaidInPart
	}
}
