package payments

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visithours"
)

const (
	fieldFrom = "from"
	fieldTo   = "to"

	msgNotByTheHour   = "This Contract is not sold by the hour, so an Invoice cannot fill in from hours worked."
	msgNoHoursToBill  = "There are no hours to bill for these dates."
	msgHoursChanged   = "The hours changed while you had this open. Check them and create the Invoice again."
	msgFromMalformed  = "Enter the first day as a real date, like 2027-04-23."
	msgToMalformed    = "Enter the last day as a real date, like 2027-04-23."
	msgDaysBackwards  = "The last day cannot be before the first day."
	diffKeyHoursCents = "hoursCents"
	diffKeyVisits     = "visits"
)

// HoursDays are the days a fill-in covers, YYYY-MM-DD in the Practice's zone,
// each optional and both included. With neither it covers every hour not yet
// billed, a Visit with no date among them.
type HoursDays struct {
	From *string `json:"from,omitempty"`
	To   *string `json:"to,omitempty"`
}

// CoveredVisit is the minutes of one kind an Invoice covers of one Visit.
// Minutes below zero take back what an earlier Invoice covered, after the
// Visit was corrected.
type CoveredVisit struct {
	VisitID string         `json:"visitId"`
	Kind    carehours.Kind `json:"kind"`
	Minutes int64          `json:"minutes"`
}

// InvoiceHoursRequest fills an Invoice in from hours worked (#4285). Visits
// are the ones on the screen: if they are no longer what the days come to,
// nothing is raised.
type InvoiceHoursRequest struct {
	HoursDays
	Visits []CoveredVisit `json:"visits"`
}

// InvoiceVisit is a CoveredVisit as Staff read it. Day is absent for a Visit
// with no date.
type InvoiceVisit struct {
	CoveredVisit
	Day       *string `json:"day,omitempty"`
	DoulaName string  `json:"doulaName"`
}

// UnmeasuredVisit is a Visit that was given and has no length, so no hours.
type UnmeasuredVisit struct {
	VisitID   string `json:"visitId"`
	Day       string `json:"day"`
	DoulaName string `json:"doulaName"`
}

// HoursTotal is what a fill-in covers of one kind. OverMinutes were worked
// and are more than the Contract holds, so they are not billed.
type HoursTotal struct {
	Kind        carehours.Kind `json:"kind"`
	Minutes     int64          `json:"minutes"`
	OverMinutes int64          `json:"overMinutes"`
	AmountCents *int64         `json:"amountCents,omitzero"`
}

// InvoiceHoursResponse is what an Invoice fills in with. A contractor reads
// all of it but the money (ADR-0008).
type InvoiceHoursResponse struct {
	Visits  []InvoiceVisit    `json:"visits"`
	Missing []UnmeasuredVisit `json:"missing"`
	Totals  []HoursTotal      `json:"totals"`
	// HoursCents is what the hours come to at the Contract's rates, and
	// AmountCents what the Invoice is filled in with: HoursCents, held to
	// UnbilledCents, what is left to bill.
	HoursCents    *int64 `json:"hoursCents,omitzero"`
	AmountCents   *int64 `json:"amountCents,omitzero"`
	UnbilledCents *int64 `json:"unbilledCents,omitzero"`
}

// PostInvoiceHoursHandler reads what an Invoice would fill in with, and
// writes nothing. Must be mounted behind staffauth.Middleware.
func PostInvoiceHoursHandler() apierr.Endpoint[InvoiceHoursResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[InvoiceHoursResponse], r *http.Request, c staffauth.Call) {
		var req HoursDays
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		contractID, priceCents, err := fetchCurrentContract(r.Context(), c.Tx, c.EngagementID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgNotByTheHour, http.StatusConflict)
			return
		}
		var fill *hoursFill
		var refusal *invoiceRefusal
		var billing ContractBilling
		if err == nil {
			fill, refusal, err = fillFromHours(r.Context(), c.Tx, c.PracticeID, c.EngagementID, contractID, req)
		}
		if err == nil && refusal == nil {
			billing, err = contractBilling(r.Context(), c.Tx, contractID, priceCents)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refusal != nil {
			refusal.write(w)
			return
		}
		resp := InvoiceHoursResponse{Visits: fill.visits, Missing: fill.missing, Totals: fill.totals}
		if c.Reader.IsAmbientContractor() {
			for i := range resp.Totals {
				resp.Totals[i].AmountCents = nil
			}
		} else {
			amountCents := fill.heldTo(billing)
			resp.HoursCents, resp.AmountCents, resp.UnbilledCents = &fill.cents, &amountCents, &billing.UnbilledCents
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.EngagementReach("Engagement not found"))
}

// hoursFill is the hours an Invoice covers and what they come to.
type hoursFill struct {
	visits  []InvoiceVisit
	missing []UnmeasuredVisit
	totals  []HoursTotal
	cents   int64
}

func (f *hoursFill) heldTo(billing ContractBilling) int64 {
	return max(min(f.cents, billing.UnbilledCents), 0)
}

func (f *hoursFill) covers(named []CoveredVisit) bool {
	return slices.EqualFunc(f.visits, named, func(a InvoiceVisit, b CoveredVisit) bool { return a.CoveredVisit == b })
}

// activityFields says on the Invoice's Activity entry which Visits it covers.
func (f *hoursFill) activityFields() map[string]any {
	visits := make([]map[string]any, 0, len(f.visits))
	for _, v := range f.visits {
		visit := map[string]any{activity.DiffKeyVisitID: v.VisitID, "kind": v.Kind, "minutes": v.Minutes}
		if v.Day != nil {
			visit["day"] = *v.Day
		}
		visits = append(visits, visit)
	}
	return map[string]any{diffKeyHoursCents: f.cents, diffKeyVisits: visits}
}

// hoursToBill is the fill-in req names, refused unless it is still what the
// Visits come to. The caller holds the Contract. This holds the Visits, so
// nobody corrects one until the Invoice is written.
func hoursToBill(ctx context.Context, c staffauth.Call, contractID string, req InvoiceHoursRequest) (*hoursFill, *invoiceRefusal, error) {
	if _, err := c.Tx.ExecContext(ctx,
		`SELECT 1 FROM visits WHERE engagement_id = $1 ORDER BY id FOR NO KEY UPDATE`, c.EngagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("payments: hold visits: %w", err)
	}
	fill, refusal, err := fillFromHours(ctx, c.Tx, c.PracticeID, c.EngagementID, contractID, req.HoursDays)
	if err != nil || refusal != nil {
		return nil, refusal, err
	}
	if !fill.covers(req.Visits) {
		return nil, &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeHoursChanged, message: msgHoursChanged}, nil
	}
	if fill.cents <= 0 {
		return nil, &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeFailedPrecondition, message: msgNoHoursToBill}, nil
	}
	return fill, nil, nil
}

// fillFromHours is the hours worked on days that no Invoice has billed, at
// contractID's own rates.
//
// A Visit's unbilled minutes are its minutes now less what standing Invoices
// cover, so one corrected after it was billed bills the difference, or takes
// it back; one that no longer counts at all is taken back whole. Hours over what the Contract holds are left out (ADR-0084), the
// latest first. Minutes billed on another Contract of the Engagement stay
// billed.
func fillFromHours(ctx context.Context, tx *sql.Tx, practiceID, engagementID, contractID string, days HoursDays) (*hoursFill, *invoiceRefusal, error) {
	refusal := days.check()
	if refusal != nil {
		return nil, refusal, nil
	}
	rates, err := readHourlyRates(ctx, tx, contractID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	hours, err := visithours.Read(ctx, tx, engagementID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("payments: %w", err)
	}
	if hours == nil || rates == nil {
		return nil, &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeFailedPrecondition, message: msgNotByTheHour}, nil
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("payments: %w", err)
	}
	billed, err := readBilledMinutes(ctx, tx, engagementID, contractID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	return fillFrom(hours, rates, billed, days, zone), nil, nil
}

func fillFrom(hours *visithours.Hours, rates map[carehours.Kind]int64, billed billedMinutes, days HoursDays, zone *time.Location) *hoursFill {
	fill := &hoursFill{visits: []InvoiceVisit{}, missing: []UnmeasuredVisit{}, totals: []HoursTotal{}}
	room := map[carehours.Kind]int64{}
	for _, b := range hours.Balances {
		room[b.Kind] = b.BoughtMinutes
	}
	for key, minutes := range billed.here {
		room[key.kind] -= minutes
	}

	added, over := map[carehours.Kind]int64{}, map[carehours.Kind]int64{}
	cover := func(v visithours.Visit, day *string, kind carehours.Kind, minutes int64) {
		room[kind] -= minutes
		added[kind] += minutes
		fill.visits = append(fill.visits, InvoiceVisit{CoveredVisit{VisitID: v.ID, Kind: kind, Minutes: minutes}, day, v.DoulaName})
	}
	type unbilled struct {
		visit   visithours.Visit
		day     *string
		minutes int64
	}
	kinds := []carehours.Kind{carehours.AnyTime, carehours.Daytime, carehours.Overnight}
	for _, v := range slices.Backward(hours.Uncounted) {
		day := dayIn(v.At, zone)
		if !days.hold(day) {
			continue
		}
		for _, kind := range kinds {
			if minutes := billed.here[billedKey{v.ID, kind}]; minutes != 0 {
				cover(v, day, kind, -minutes)
			}
		}
	}
	var worked []unbilled
	for _, v := range slices.Backward(hours.Used) {
		day := dayIn(v.At, zone)
		if !days.hold(day) {
			continue
		}
		for _, kind := range kinds {
			var now int64
			if kind == v.Kind {
				now = max(v.Minutes-billed.elsewhere[v.ID], 0)
			}
			switch minutes := now - billed.here[billedKey{v.ID, kind}]; {
			case minutes < 0:
				cover(v, day, kind, minutes)
			case minutes > 0:
				worked = append(worked, unbilled{v, day, minutes})
			}
		}
	}
	for _, u := range worked {
		kind := u.visit.Kind
		held := min(u.minutes, max(room[kind], 0))
		over[kind] += u.minutes - held
		if held > 0 {
			cover(u.visit, u.day, kind, held)
		}
	}

	for _, kind := range kinds {
		if added[kind] == 0 && over[kind] == 0 {
			continue
		}
		before := billed.total(kind)
		cents := signedPrice(before+added[kind], rates[kind]) - signedPrice(before, rates[kind])
		fill.cents += cents
		fill.totals = append(fill.totals, HoursTotal{Kind: kind, Minutes: added[kind], OverMinutes: over[kind], AmountCents: &cents})
	}
	for _, v := range slices.Backward(hours.Missing) {
		if day := dayIn(v.At, zone); days.hold(day) {
			fill.missing = append(fill.missing, UnmeasuredVisit{VisitID: v.ID, Day: *day, DoulaName: v.DoulaName})
		}
	}
	return fill
}

// signedPrice is carehours.Price for a total that a void can leave below zero.
func signedPrice(minutes, centsPerHour int64) int64 {
	if minutes < 0 {
		return -carehours.Price(-minutes, centsPerHour)
	}
	return carehours.Price(minutes, centsPerHour)
}

func dayIn(at *time.Time, zone *time.Location) *string {
	if at == nil {
		return nil
	}
	return new(practiceDay(*at, zone))
}

func (d HoursDays) check() *invoiceRefusal {
	for _, end := range []struct {
		day            *string
		field, message string
	}{{d.From, fieldFrom, msgFromMalformed}, {d.To, fieldTo, msgToMalformed}} {
		if end.day == nil {
			continue
		}
		if _, isDay := parseDay(*end.day); !isDay {
			return badField(end.message, end.field, end.message)
		}
	}
	if d.From != nil && d.To != nil && *d.To < *d.From {
		return badField(msgDaysBackwards, fieldTo, msgDaysBackwards)
	}
	return nil
}

func (d HoursDays) hold(day *string) bool {
	if d.From == nil && d.To == nil {
		return true
	}
	return day != nil && (d.From == nil || *day >= *d.From) && (d.To == nil || *day <= *d.To)
}

// readHourlyRates is contractID's rate for each kind of hours, nil unless the
// Contract is signed and sold by the hour.
func readHourlyRates(ctx context.Context, tx *sql.Tx, contractID string) (map[carehours.Kind]int64, error) {
	var hourly, overnight *int64
	err := tx.QueryRowContext(ctx,
		`SELECT hourly_cents, overnight_hourly_cents FROM contracts WHERE id = $1 AND status = 'signed'`, contractID,
	).Scan(&hourly, &overnight)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: read hourly rates: %w", err)
	}
	switch {
	case hourly == nil:
		return nil, nil //nolint:nilnil // not sold by the hour is an answer, not a failure
	case overnight == nil:
		return map[carehours.Kind]int64{carehours.AnyTime: *hourly}, nil
	}
	return map[carehours.Kind]int64{carehours.Daytime: *hourly, carehours.Overnight: *overnight}, nil
}

type billedKey struct {
	visitID string
	kind    carehours.Kind
}

// billedMinutes is what an Engagement's standing Invoices cover: here on the
// Contract being billed, elsewhere on its others.
type billedMinutes struct {
	here      map[billedKey]int64
	elsewhere map[string]int64
}

func (b billedMinutes) total(kind carehours.Kind) int64 {
	var total int64
	for key, minutes := range b.here {
		if key.kind == kind {
			total += minutes
		}
	}
	return total
}

func readBilledMinutes(ctx context.Context, tx *sql.Tx, engagementID, contractID string) (billedMinutes, error) {
	billed := billedMinutes{here: map[billedKey]int64{}, elsewhere: map[string]int64{}}
	rows, err := tx.QueryContext(ctx,
		`SELECT h.visit_id, h.kind::text, i.contract_id = $2, sum(h.minutes)::bigint
		   FROM contracts c
		   JOIN invoices i ON i.contract_id = c.id AND i.status <> 'void'
		   JOIN invoice_visit_hours h ON h.invoice_id = i.id
		  WHERE c.engagement_id = $1
		  GROUP BY 1, 2, 3`, engagementID, contractID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return billed, fmt.Errorf("payments: read billed minutes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var key billedKey
		var isHere bool
		var minutes int64
		if err := rows.Scan(&key.visitID, &key.kind, &isHere, &minutes); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return billed, fmt.Errorf("payments: scan billed minutes: %w", err)
		}
		if isHere {
			billed.here[key] = minutes
		} else {
			billed.elsewhere[key.visitID] += minutes
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return billed, fmt.Errorf("payments: iterate billed minutes: %w", err)
	}
	return billed, nil
}

// writeHours stores what invoiceID covers, in one statement, which is what
// the table's own check on it reads.
func writeHours(ctx context.Context, tx *sql.Tx, practiceID, invoiceID string, fill *hoursFill) error {
	covered := make([]CoveredVisit, 0, len(fill.visits))
	for _, v := range fill.visits {
		covered = append(covered, v.CoveredVisit)
	}
	encoded, err := json.Marshal(covered)
	if err != nil {
		// coverage:ignore reason: a slice of strings and int64s always marshals
		return fmt.Errorf("payments: encode covered visits: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO invoice_visit_hours (invoice_id, visit_id, practice_id, kind, minutes)
		 SELECT $1, v."visitId", $2, v.kind, v.minutes
		   FROM jsonb_to_recordset($3::jsonb) AS v("visitId" uuid, kind hours_kind, minutes bigint)`,
		invoiceID, practiceID, string(encoded)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: store covered visits: %w", err)
	}
	return nil
}

// addHours sets on each of items the Visits it covers, oldest first.
func addHours(ctx context.Context, tx *sql.Tx, items []InvoiceView, zone *time.Location) error {
	place := map[string]int{}
	ids := make([]string, 0, len(items))
	for i, it := range items {
		if it.HoursCents != nil {
			place[it.ID] = i
			ids = append(ids, it.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT h.invoice_id, h.visit_id, h.kind::text, h.minutes, COALESCE(v.started_at, v.scheduled_at), COALESCE(s.name, $2)
		   FROM invoice_visit_hours h
		   JOIN visits v ON v.id = h.visit_id
		   LEFT JOIN staff s ON s.id = v.staff_id
		  WHERE h.invoice_id = ANY($1::uuid[])
		  ORDER BY COALESCE(v.started_at, v.scheduled_at, v.created_at), h.visit_id, h.kind`, ids, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: list covered visits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var invoiceID string
		var v InvoiceVisit
		var at *time.Time
		if err := rows.Scan(&invoiceID, &v.VisitID, &v.Kind, &v.Minutes, &at, &v.DoulaName); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("payments: scan covered visit: %w", err)
		}
		v.Day = dayIn(at, zone)
		it := &items[place[invoiceID]]
		it.Visits = append(it.Visits, v)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("payments: iterate covered visits: %w", err)
	}
	return nil
}
