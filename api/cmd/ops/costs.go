package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
)

const (
	costKindPlatform = "platform"
	costKindOverhead = "overhead"

	costSourceMeasured = "measured"
	costSourceEntered  = "entered"

	gcpVendor = "GCP"

	maxVendorLength = 80
	maxNoteLength   = 500
	// One million dollars a vendor a month is far past any invoice this company will see.
	maxCostLineCents = 100_000_000
)

const (
	msgCostLineOtherField = "Send only the month, vendor, kind, amount and note. Who enters the line comes from your sign-in."
	msgCostVendor         = "Enter the vendor's name, up to 80 characters."
	msgCostVendorReserved = "That line is read or estimated, so it is not entered."
	msgCostKind           = "Choose Platform or Overhead."
	msgCostAmount         = "Enter the amount in cents, from 0 up to 100000000."
	msgCostNote           = "Keep the note to 500 characters."
	msgCostKeyReused      = "This Idempotency-Key was already used to enter a different line. Nothing has changed."
)

// AmountCents is null for a line whose source could not be read.
// EnteredBy, EnteredAt and Note are empty for a measured line, and Month
// is set only on the answer to an entering.
type costLine struct {
	Month       string     `json:"month,omitempty"`
	Vendor      string     `json:"vendor"`
	Kind        string     `json:"kind"`
	Source      string     `json:"source"`
	AmountCents *int64     `json:"amountCents"`
	Note        string     `json:"note"`
	EnteredBy   *string    `json:"enteredBy"`
	EnteredAt   *time.Time `json:"enteredAt"`
	// On an entered line that replaced an estimated one, what the estimate was, so the gap shows.
	EstimateCents *int64 `json:"estimateCents,omitempty"`
}

// What Stedi charged, once entered, takes the place of the estimated Stedi line, which stays beside it as the estimate.
func enteredOverEstimate(lines []costLine) []costLine {
	estimate := slices.IndexFunc(lines, func(l costLine) bool { return l.Vendor == stediVendor && l.Source == costSourceEstimated })
	entered := slices.IndexFunc(lines, func(l costLine) bool {
		return strings.EqualFold(l.Vendor, stediVendor) && l.Source == costSourceEntered
	})
	if estimate < 0 || entered < 0 {
		return lines
	}
	lines[entered].Vendor = stediVendor
	lines[entered].EstimateCents = lines[estimate].AmountCents
	return slices.Delete(lines, estimate, estimate+1)
}

type engagementsView struct {
	CreditsSpent int `json:"creditsSpent"`
	Granted      int `json:"granted"`
}

type costTotals struct {
	PlatformCents int64 `json:"platformCents"`
	OverheadCents int64 `json:"overheadCents"`
	// False while a Platform line could not be read, so the total leaves it out.
	PlatformComplete bool `json:"platformComplete"`
	// The estimated lines that carry a cost per use, over Practices not for testing.
	MarginalCents int64 `json:"marginalCents"`
}

// Each is null when no Credit was spent.
type perEngagement struct {
	RevenueCents  *int64 `json:"revenueCents"`
	PlatformCents *int64 `json:"platformCents"`
	OverheadCents *int64 `json:"overheadCents"`
	MarginalCents *int64 `json:"marginalCents"`
}

type unitCostRead struct {
	Month         string          `json:"month"`
	Months        []string        `json:"months"`
	Engagements   engagementsView `json:"engagements"`
	RevenueCents  int64           `json:"revenueCents"`
	Lines         []costLine      `json:"lines"`
	Totals        costTotals      `json:"totals"`
	PerEngagement perEngagement   `json:"perEngagement"`
	Practices     []practiceCost  `json:"practices"`
}

// The average to the nearest cent, half up.
func perCredit(totalCents int64, credits int) *int64 {
	if credits == 0 {
		return nil
	}
	n := int64(credits)
	share := (totalCents + n/2) / n
	if totalCents < 0 {
		share = (totalCents - n/2) / n
	}
	return &share
}

// GCP and Stripe are asked first, with no database connection held, so the one connection this takes is for the reads.
func unitCost(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		month, lastClosed, ok := closedMonth(w, r)
		if !ok {
			return
		}
		measured := []costLine{readGCPLine(r.Context(), d.GCPSpend, month), readStripeFeeLine(r.Context(), d.StripeFees, month)}

		tx, ok := dbtx.BeginReadOnly(w, r, d.DB)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		read, err := readUnitCost(r.Context(), tx, month, lastClosed, measured)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, read)
	}
}

func readGCPLine(ctx context.Context, source spendSource, month time.Time) costLine {
	line := costLine{Vendor: gcpVendor, Kind: costKindPlatform, Source: costSourceMeasured}
	if source == nil {
		return line
	}
	cents, err := source.SpendCents(ctx, month, month.AddDate(0, 1, 0))
	if err != nil {
		log.Printf("doula-ops: unit cost: billing export: %v", err)
		return line
	}
	line.AmountCents = &cents
	return line
}

func readUnitCost(ctx context.Context, tx *sql.Tx, month, lastClosed time.Time, measured []costLine) (unitCostRead, error) {
	read := unitCostRead{Month: month.Format(monthLayout), Lines: measured, Totals: costTotals{PlatformComplete: true}}

	months, err := closedMonths(ctx, tx, lastClosed)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	read.Months = months

	if err := tx.QueryRowContext(ctx, `SELECT credits_spent, granted_spent, revenue_cents FROM ops_unit_cost_credits($1, $2)`,
		month, month.AddDate(0, 1, 0)).Scan(&read.Engagements.CreditsSpent, &read.Engagements.Granted, &read.RevenueCents); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, fmt.Errorf("read unit cost credits: %w", err)
	}

	if read.Practices, err = readPracticeCosts(ctx, tx, month); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	platformEmails, err := readPlatformEmails(ctx, tx, month)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	estimated, marginal := estimatedLines(read.Practices, platformEmails)
	read.Lines = append(read.Lines, estimated...)
	read.Totals.MarginalCents = marginal

	entered, err := enteredLines(ctx, tx, month)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	read.Lines = enteredOverEstimate(append(read.Lines, entered...))

	for _, line := range read.Lines {
		if line.Kind == costKindPlatform && line.AmountCents == nil {
			read.Totals.PlatformComplete = false
		}
		if line.AmountCents == nil {
			continue
		}
		if line.Kind == costKindPlatform {
			read.Totals.PlatformCents += *line.AmountCents
		} else {
			read.Totals.OverheadCents += *line.AmountCents
		}
	}
	spent := read.Engagements.CreditsSpent
	read.PerEngagement = perEngagement{
		RevenueCents:  perCredit(read.RevenueCents, spent),
		PlatformCents: perCredit(read.Totals.PlatformCents, spent),
		OverheadCents: perCredit(read.Totals.OverheadCents, spent),
		MarginalCents: perCredit(marginal, spent),
	}
	return read, nil
}

// The latest entering of each vendor for the month, vendors compared without regard to case.
func enteredLines(ctx context.Context, tx *sql.Tx, month time.Time) ([]costLine, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT DISTINCT ON (lower(l.vendor)) l.vendor, l.kind, l.amount_cents, l.note, o.name, l.created_at
		   FROM operator_cost_lines l
		   JOIN operator_acts a ON a.id = l.operator_act_id
		   JOIN operators o ON o.id = a.operator_id
		  WHERE l.month = $1
		  ORDER BY lower(l.vendor), l.id DESC`, month.Format(time.DateOnly))
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read cost lines: %w", err)
	}
	defer func() { _ = rows.Close() }()
	lines := []costLine{}
	for rows.Next() {
		line := costLine{Source: costSourceEntered}
		var cents int64
		var by string
		var at time.Time
		if err := rows.Scan(&line.Vendor, &line.Kind, &cents, &line.Note, &by, &at); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("scan cost line: %w", err)
		}
		line.AmountCents, line.EnteredBy, line.EnteredAt = &cents, &by, &at
		lines = append(lines, line)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read cost lines: %w", err)
	}
	return lines, nil
}

var costLineFields = map[string]bool{"month": true, "vendor": true, "kind": true, "amountCents": true, "note": true}

type costLineRequest struct {
	Month       string `json:"month"`
	Vendor      string `json:"vendor"`
	Kind        string `json:"kind"`
	AmountCents int64  `json:"amountCents"`
	Note        string `json:"note"`
}

type costLineActDetails struct {
	RequestKey  string `json:"requestKey"`
	Month       string `json:"month"`
	Vendor      string `json:"vendor"`
	Kind        string `json:"kind"`
	AmountCents int64  `json:"amountCents"`
}

// A refused field is named in details, so the form points at it.
func (req *costLineRequest) refusals(lastClosed time.Time) map[string]string {
	refused := map[string]string{}
	req.Vendor = strings.TrimSpace(req.Vendor)
	if n := utf8.RuneCountInString(req.Vendor); n == 0 || n > maxVendorLength {
		refused["vendor"] = msgCostVendor
	} else if reservedVendor(req.Vendor) {
		refused["vendor"] = msgCostVendorReserved
	}
	if parsed, err := time.ParseInLocation(monthLayout, req.Month, businessZone); err != nil || parsed.After(lastClosed) {
		refused["month"] = msgMonthNotClosed
	}
	if req.Kind != costKindPlatform && req.Kind != costKindOverhead {
		refused["kind"] = msgCostKind
	}
	if req.AmountCents < 0 || req.AmountCents > maxCostLineCents {
		refused["amountCents"] = msgCostAmount
	}
	if utf8.RuneCountInString(req.Note) > maxNoteLength {
		refused["note"] = msgCostNote
	}
	return refused
}

func (req costLineRequest) view(by string, at time.Time) costLine {
	cents := req.AmountCents
	return costLine{
		Month: req.Month, Vendor: req.Vendor, Kind: req.Kind, Source: costSourceEntered, AmountCents: &cents,
		Note: req.Note, EnteredBy: &by, EnteredAt: &at,
	}
}

func costLineAct(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "line")
		if !ok {
			return
		}
		var req costLineRequest
		if !decodeDeclared(w, r, costLineFields, msgCostLineOtherField, &req) {
			return
		}
		now := clock.Now(r.Context())
		if refused := req.refusals(monthOf(now).AddDate(0, -1, 0)); len(refused) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "Check the line and send it again.", refused)
			return
		}

		op := signedIn(r)
		tx, ok := beginSpentAct(w, r, db, op, actCostLineRecorded, requestKey)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		var prior costLineRequest
		var priorAt time.Time
		err := tx.QueryRowContext(r.Context(),
			`SELECT to_char(l.month, 'YYYY-MM'), l.vendor, l.kind, l.amount_cents, l.note, l.created_at
			   FROM operator_cost_lines l JOIN operator_acts a ON a.id = l.operator_act_id
			  WHERE a.operator_id = $1 AND a.action = $2 AND a.details->>'requestKey' = $3`,
			op.ID, actCostLineRecorded, requestKey).Scan(&prior.Month, &prior.Vendor, &prior.Kind, &prior.AmountCents, &prior.Note, &priorAt)
		if err == nil {
			if prior != req {
				apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgCostKeyReused, nil)
				return
			}
			if !dbtx.Commit(w, tx) {
				// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
				return
			}
			apierr.WriteJSON(w, http.StatusOK, prior.view(op.Name, priorAt))
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		actID, err := recordAct(r.Context(), tx, op, actCostLineRecorded, nil,
			costLineActDetails{RequestKey: requestKey, Month: req.Month, Vendor: req.Vendor, Kind: req.Kind, AmountCents: req.AmountCents}, op.StepUpAt, now)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if _, err := tx.ExecContext(r.Context(),
			`INSERT INTO operator_cost_lines (month, vendor, kind, amount_cents, note, operator_act_id, created_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			req.Month+"-01", req.Vendor, req.Kind, req.AmountCents, req.Note, actID, now); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, req.view(op.Name, now))
	}
}
