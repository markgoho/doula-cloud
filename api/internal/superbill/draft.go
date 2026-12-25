package superbill

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visit"
)

// Status is where a Superbill stands, matching the superbill_status enum.
type Status string

// The three statuses.
const (
	StatusDraft  Status = "draft"
	StatusIssued Status = "issued"
	StatusVoided Status = "voided"
)

// MsgNotADraft is the refusal of a change to a Superbill that is no longer
// a draft.
const MsgNotADraft = "This Superbill is no longer a draft, so its lines can't be changed."

// MsgVisitOnAnotherSuperbill is the refusal of a line for a Visit that is
// already on another Superbill that is not void.
const MsgVisitOnAnotherSuperbill = "A Visit on these lines is already on another Superbill."

// MsgVisitOnAClaim is the refusal of a line for a Visit that is already on a
// Claim that is not void (#3473): the same care is never billed to a payer
// and asked of the Client's own insurer.
const MsgVisitOnAClaim = "A Visit on these lines is already on a Claim."

// MsgVisitNotOver is the refusal of a line for a Visit whose care is not over
// (visit.Moment.Given, #4087), when the lines are saved and when the Superbill
// is issued.
const MsgVisitNotOver = "A Visit on these lines isn't over yet."

const detailVisitNotOver = "This Visit isn't over yet. Remove this line or, if the Visit has ended, add how long it lasted under Visits"

const maxLines = 200

const visitTimesColumns = `COALESCE(v.started_at, v.scheduled_at), v.duration_minutes, v.scheduled_end_at`

type visitTimes struct {
	start      *time.Time
	minutes    *int
	plannedEnd *time.Time
}

// given is false for a Visit with no start, which draftedLines leaves out too.
func (t visitTimes) given(now time.Time) bool {
	return t.start != nil && visit.Moment{Start: *t.start, Minutes: t.minutes, PlannedEnd: t.plannedEnd}.Given(now)
}

// Line is one line of a Superbill as a Staff member reads it.
type Line struct {
	LineID             string      `json:"lineId"`
	VisitID            *string     `json:"visitId,omitempty"`
	ServiceDate        string      `json:"serviceDate"`
	ServiceType        ServiceType `json:"serviceType"`
	ProcedureCode      string      `json:"procedureCode"`
	Modifier           *string     `json:"modifier,omitempty"`
	Minutes            *int        `json:"minutes,omitempty"`
	Units              int         `json:"units"`
	PlaceOfService     string      `json:"placeOfService"`
	DiagnosisCode      string      `json:"diagnosisCode"`
	ChargeCents        int64       `json:"chargeCents"`
	StaffID            *string     `json:"staffId,omitempty"`
	StaffName          *string     `json:"staffName,omitempty"`
	StaffNPI           *string     `json:"staffNpi,omitempty"`
	StaffCertification *string     `json:"staffCertification,omitempty"`
}

// VisitLine is the line a new draft gives a Visit.
type VisitLine struct {
	VisitID        string      `json:"visitId"`
	ServiceDate    string      `json:"serviceDate"`
	ServiceType    ServiceType `json:"serviceType"`
	ProcedureCode  string      `json:"procedureCode"`
	Units          int         `json:"units"`
	PlaceOfService string      `json:"placeOfService"`
	DiagnosisCode  string      `json:"diagnosisCode"`
	ChargeCents    int64       `json:"chargeCents"`
	StaffID        string      `json:"staffId"`
	StaffName      string      `json:"staffName"`
}

func (l VisitLine) request() LineRequest {
	return LineRequest{
		VisitID: &l.VisitID, ServiceDate: l.ServiceDate, ServiceType: l.ServiceType, ProcedureCode: l.ProcedureCode, Units: &l.Units,
		PlaceOfService: l.PlaceOfService, DiagnosisCode: l.DiagnosisCode, ChargeCents: l.ChargeCents, StaffID: &l.StaffID,
	}
}

// DraftView is a Superbill with its lines and the three figures the prepare
// screen shows: what the Client has paid, what this Superbill's lines come
// to, and what is left after the Engagement's other issued Superbills.
type DraftView struct {
	SuperbillID  string     `json:"superbillId"`
	EngagementID string     `json:"engagementId"`
	Status       Status     `json:"status"`
	Reference    *string    `json:"reference,omitempty"`
	CreatedAt    time.Time  `json:"createdAt"`
	VoidedAt     *time.Time `json:"voidedAt,omitempty"`
	VoidedByName *string    `json:"voidedByName,omitempty"`
	VoidReason   *string    `json:"voidReason,omitempty"`
	Lines        []Line     `json:"lines"`
	// VisitLines is a line for each Visit this draft may hold, those on its
	// lines now included. It is empty once the Superbill is not a draft.
	VisitLines            []VisitLine `json:"visitLines"`
	AmountPaidCents       int64       `json:"amountPaidCents"`
	OnLinesCents          int64       `json:"onLinesCents"`
	OnOtherSuperbillCents int64       `json:"onOtherSuperbillsCents"`
	LeftCents             int64       `json:"leftCents"`
	// IncludeContractPrice is whether the document prints the Contract's
	// price. ContractPrice is live on a draft and frozen after; a draft that
	// could not print one has none, and ContractPriceRefusal says why.
	IncludeContractPrice bool           `json:"includeContractPrice"`
	ContractPrice        *ContractPrice `json:"contractPrice,omitempty"`
	ContractPriceRefusal string         `json:"contractPriceRefusal,omitempty"`
	// IncludeHours is whether the document prints the hours of its postpartum
	// lines, and Hours is them: live on a draft and frozen after.
	IncludeHours bool      `json:"includeHours"`
	Hours        HoursView `json:"hours"`
	// IncludeBirthDate is whether the document prints BirthDate, which is
	// there only where a live birth is recorded.
	IncludeBirthDate bool    `json:"includeBirthDate"`
	BirthDate        *string `json:"birthDate,omitempty"`
	Options          Options `json:"options"`
}

// DoulaOption is a Doula a line may name.
type DoulaOption struct {
	StaffID string `json:"staffId"`
	Name    string `json:"name"`
}

// Options is everything the prepare screen offers and starts from, so the
// screen holds no list or default of its own.
type Options struct {
	ServiceTypes    []Option      `json:"serviceTypes"`
	PlacesOfService []Option      `json:"placesOfService"`
	DiagnosisCodes  []Option      `json:"diagnosisCodes"`
	ProcedureCodes  []string      `json:"procedureCodes"`
	Doulas          []DoulaOption `json:"doulas"`
	Defaults        LineDefaults  `json:"defaults"`
}

// Summary is one row of an Engagement's Superbill list.
type Summary struct {
	SuperbillID string     `json:"superbillId"`
	Status      Status     `json:"status"`
	Reference   *string    `json:"reference,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
	IssuedAt    *time.Time `json:"issuedAt,omitempty"`
	VoidedAt    *time.Time `json:"voidedAt,omitempty"`
	VoidReason  *string    `json:"voidReason,omitempty"`
	LineCount   int        `json:"lineCount"`
	TotalCents  int64      `json:"totalCents"`
}

// ListResponse is an Engagement's Superbills and the amount its Client has
// paid. It is not paged: one Engagement carries a handful of Superbills, each
// holding a Visit on at most one at a time, and the totals are over all of
// them, so a page would be a wrong answer.
type ListResponse struct {
	Items           []Summary `json:"items"`
	AmountPaidCents int64     `json:"amountPaidCents"`
	// IssuedChargesCents and OutOfDate are derived on every read; see Standing.
	IssuedChargesCents int64 `json:"issuedChargesCents"`
	OutOfDate          bool  `json:"outOfDate"`
}

// LineRequest is one line a Staff member sends. Units left out are worked
// out from the minutes and the code.
type LineRequest struct {
	VisitID        *string     `json:"visitId,omitempty"`
	ServiceDate    string      `json:"serviceDate"`
	ServiceType    ServiceType `json:"serviceType"`
	ProcedureCode  string      `json:"procedureCode"`
	Modifier       *string     `json:"modifier,omitempty"`
	Minutes        *int        `json:"minutes,omitempty"`
	Units          *int        `json:"units"`
	PlaceOfService string      `json:"placeOfService"`
	DiagnosisCode  string      `json:"diagnosisCode"`
	ChargeCents    int64       `json:"chargeCents"`
	StaffID        *string     `json:"staffId,omitempty"`
}

// ReplaceLinesRequest is the full set of lines a draft ends up with, and
// whether it prints the Contract's price, the hours and the date of the
// birth, none of which it does unless asked.
type ReplaceLinesRequest struct {
	Lines                []LineRequest `json:"lines"`
	IncludeContractPrice bool          `json:"includeContractPrice,omitempty"`
	IncludeHours         bool          `json:"includeHours,omitempty"`
	IncludeBirthDate     bool          `json:"includeBirthDate,omitempty"`
}

func wrap(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only reached on a DB failure, not exercised by unit tests
	return fmt.Errorf("superbill: %w", err)
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: only reached on a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

func lockEngagement(ctx context.Context, tx *sql.Tx, engagementID string) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "superbill-draft:"+engagementID)
	return wrap(err)
}

// resolveDraft finds a Superbill on this Engagement at this Practice and
// locks it, writing the 404 itself when there is none.
func resolveDraft(w http.ResponseWriter, r *http.Request, c staffauth.Call) (Status, bool) {
	var status Status
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT status::text FROM superbills WHERE id = $1 AND engagement_id = $2 AND practice_id = $3 FOR UPDATE`,
		c.ID("superbillId"), c.EngagementID, c.PracticeID,
	).Scan(&status)
	if err == sql.ErrNoRows {
		apierr.WriteError(w, "Superbill not found", http.StatusNotFound)
		return "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return "", false
	}
	return status, true
}

// lockedDraft takes the Engagement's lock and resolves the Superbill, writing
// the refusal itself when there is none or it is no longer a draft.
func lockedDraft(w http.ResponseWriter, r *http.Request, c staffauth.Call, notDraft string) bool {
	if err := lockEngagement(r.Context(), c.Tx, c.EngagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	status, ok := resolveDraft(w, r, c)
	if !ok {
		return false
	}
	if status != StatusDraft {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, notDraft, nil)
		return false
	}
	return true
}

// PracticeToday is the Practice's current date, which a Claim reads too.
func PracticeToday(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	day, err := practicetimezone.Today(ctx, tx, practiceID)
	return string(day), wrap(err)
}

// PostDraftHandler starts a Superbill draft on an Engagement with one line
// for each Visit whose care has been given (visit.Moment.Given) and that is
// not on a Superbill that is not void.
func PostDraftHandler() apierr.Endpoint[DraftView] {
	return staffauth.HandlerOf(func(w apierr.Reply[DraftView], r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		if err := lockEngagement(ctx, tx, c.EngagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		var id string
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO superbills (practice_id, engagement_id, created_by) VALUES ($1, $2, $3) RETURNING id`,
			c.PracticeID, c.EngagementID, c.StaffID,
		).Scan(&id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		drafted, err := draftedLines(ctx, tx, c.PracticeID, c.EngagementID, id)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		lines := make([]LineRequest, len(drafted))
		for i, l := range drafted {
			lines[i] = l.request()
		}
		if err := insertLines(ctx, tx, c.PracticeID, id, lines); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		diff, err := json.Marshal(map[string]int{diffLineCount: len(lines)})
		if err != nil {
			// coverage:ignore reason: a map of ints always marshals cleanly, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionSuperbillDraftStarted, diff, activity.About(activity.DiffKeySuperbillID, id)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		view, err := loadView(ctx, tx, id)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusCreated, view)
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// draftedLines is a line for each Visit on the Engagement whose care has been
// given and that is on no Claim and no Superbill but this one.
func draftedLines(ctx context.Context, tx *sql.Tx, practiceID, engagementID, superbillID string) ([]VisitLine, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	var kind engagementkind.Kind
	var endedOn *string
	if err := tx.QueryRowContext(ctx,
		`SELECT kind::text, pregnancy_ended_on::text FROM engagements WHERE id = $1`, engagementID,
	).Scan(&kind, &endedOn); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT v.id, v.staff_id, COALESCE(s.name, $3), COALESCE(v.started_at, v.scheduled_at), v.duration_minutes, v.recorded_type, v.scheduled_end_at
		   FROM visits v LEFT JOIN staff s ON s.id = v.staff_id
		  WHERE v.engagement_id = $1 AND COALESCE(v.started_at, v.scheduled_at) IS NOT NULL
		    AND NOT EXISTS (SELECT 1 FROM visit_billing_claims b WHERE b.visit_id = v.id AND NOT (b.kind = 'superbill' AND b.record_id = $2))
		  ORDER BY COALESCE(v.started_at, v.scheduled_at), v.id`, engagementID, superbillID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	now := clock.Now(ctx)
	lines := []VisitLine{}
	for rows.Next() {
		var visitID, staffID, staffName string
		var m visit.Moment
		if err := rows.Scan(&visitID, &staffID, &staffName, &m.Start, &m.Minutes, &m.Recorded, &m.PlannedEnd); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		if !m.Given(now) {
			continue
		}
		st := DefaultServiceType(m, endedOn, zone, kind)
		code := DefaultProcedureCode(st)
		lines = append(lines, VisitLine{
			VisitID: visitID, ServiceDate: m.ServiceDay(visit.DeriveType(m, kind, endedOn, zone), endedOn, zone), ServiceType: st,
			ProcedureCode: code, Units: UnitsFromMinutes(code, nil), PlaceOfService: DefaultPlaceOfService(st),
			DiagnosisCode: DefaultDiagnosis(st), StaffID: staffID, StaffName: staffName,
		})
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return lines, wrap(rows.Err())
}

func insertLines(ctx context.Context, tx *sql.Tx, practiceID, superbillID string, lines []LineRequest) error {
	for i, l := range lines {
		units := 0
		if l.Units != nil {
			units = *l.Units
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO superbill_lines (practice_id, superbill_id, position, visit_id, service_date, service_type, procedure_code,
			        modifier, minutes, units, place_of_service, diagnosis_code, charge_cents, staff_id)
			 VALUES ($1, $2, $3, $4, $5, $6::superbill_service_type, $7, $8, $9, $10, $11, $12, $13, $14)`,
			practiceID, superbillID, i, l.VisitID, l.ServiceDate, string(l.ServiceType), l.ProcedureCode,
			l.Modifier, l.Minutes, units, l.PlaceOfService, l.DiagnosisCode, l.ChargeCents, l.StaffID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return nil
}

func careLines(lines []Line) []careLine {
	out := make([]careLine, len(lines))
	for i, l := range lines {
		out[i] = careLine{l.VisitID, l.ServiceType}
	}
	return out
}

func loadView(ctx context.Context, tx *sql.Tx, superbillID string) (DraftView, error) {
	v := DraftView{Lines: []Line{}, VisitLines: []VisitLine{}}
	var practiceID string
	var priceCents, paidCents *int64
	var rates hourlyRates
	if err := tx.QueryRowContext(ctx,
		`SELECT s.id, s.practice_id, s.engagement_id, s.status::text, s.reference, s.created_at, s.voided_at, st.name, s.void_reason,
		        s.include_contract_price, s.contract_price_cents, s.amount_paid_cents,
		        s.include_hours, s.contract_hourly_cents, s.contract_overnight_hourly_cents, s.include_birth_date, s.birth_date::text
		   FROM superbills s LEFT JOIN staff st ON st.id = s.voided_by WHERE s.id = $1`, superbillID,
	).Scan(&v.SuperbillID, &practiceID, &v.EngagementID, &v.Status, &v.Reference, &v.CreatedAt, &v.VoidedAt, &v.VoidedByName, &v.VoidReason,
		&v.IncludeContractPrice, &priceCents, &paidCents,
		&v.IncludeHours, &rates.HourlyCents, &rates.OvernightHourlyCents, &v.IncludeBirthDate, &v.BirthDate); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, wrap(err)
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT l.id, l.visit_id, l.service_date::text, l.service_type::text, l.procedure_code, l.modifier, l.minutes, l.units,
		        l.place_of_service, l.diagnosis_code, l.charge_cents, l.staff_id,
		        CASE WHEN sb.status = 'draft' THEN s.name ELSE l.staff_name END,
		        CASE WHEN sb.status = 'draft' THEN s.npi ELSE l.staff_npi END,
		        CASE WHEN sb.status = 'draft' THEN s.certification ELSE l.staff_certification END,
		        l.visit_minutes, l.visit_overnight
		   FROM superbill_lines l JOIN superbills sb ON sb.id = l.superbill_id LEFT JOIN staff s ON s.id = l.staff_id
		  WHERE l.superbill_id = $1 ORDER BY l.position`, superbillID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var lengths []visitLength
	for rows.Next() {
		var l Line
		var length visitLength
		if err := rows.Scan(&l.LineID, &l.VisitID, &l.ServiceDate, &l.ServiceType, &l.ProcedureCode, &l.Modifier, &l.Minutes,
			&l.Units, &l.PlaceOfService, &l.DiagnosisCode, &l.ChargeCents, &l.StaffID, &l.StaffName, &l.StaffNPI, &l.StaffCertification,
			&length.minutes, &length.overnight); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return v, wrap(err)
		}
		if l.StaffID != nil && l.StaffName == nil {
			departed := activity.DepartedStaffName
			l.StaffName = &departed
		}
		v.OnLinesCents += l.ChargeCents
		v.Lines = append(v.Lines, l)
		lengths = append(lengths, length)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return v, wrap(err)
	}
	if v.Status == StatusDraft {
		if v.VisitLines, err = draftedLines(ctx, tx, practiceID, v.EngagementID, superbillID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
	}
	if v.AmountPaidCents, err = AmountPaidCents(ctx, tx, v.EngagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, wrap(err)
	}
	if v.Status == StatusDraft {
		if v.ContractPrice, v.ContractPriceRefusal, err = contractPrice(ctx, tx, v.EngagementID, v.AmountPaidCents); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
	} else if priceCents != nil {
		v.ContractPrice = newContractPrice(*priceCents, *paidCents)
	}
	if v.Status == StatusDraft {
		care, err := readPostpartumCare(ctx, tx, v.EngagementID, v.ContractPriceRefusal, careLines(v.Lines))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
		v.Hours, v.BirthDate = care.view(), care.birthDate
		v.IncludeHours, v.IncludeBirthDate = care.prints(v.IncludeHours, v.IncludeBirthDate)
	} else {
		v.Hours = HoursView{Terms: hoursTerms(lengths, rates), HasRate: rates.HourlyCents != nil, Gaps: []HoursGap{}}
	}
	if v.OnOtherSuperbillCents, err = IssuedChargesCents(ctx, tx, v.EngagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if v.Status == StatusIssued {
		v.OnOtherSuperbillCents -= v.OnLinesCents
	}
	v.LeftCents = v.AmountPaidCents - v.OnLinesCents - v.OnOtherSuperbillCents
	doulas, err := doulaOptions(ctx, tx, superbillID, v.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	v.Options = Options{
		ServiceTypes: ServiceTypeOptions, PlacesOfService: PlaceOfServiceOptions, DiagnosisCodes: DiagnosisOptions,
		ProcedureCodes: SuggestedProcedureCodes, Doulas: doulas, Defaults: NewLineDefaults(),
	}
	return v, nil
}

// doulaOptions is who a line may name: the Practice's members who hold the
// Doula role and whoever has a Visit on this Engagement, by name, leaving out
// anyone who cannot be named on an issued Superbill.
func doulaOptions(ctx context.Context, tx *sql.Tx, superbillID, engagementID string) ([]DoulaOption, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT s.id, s.name FROM staff s
		  WHERE s.deleted_at IS NULL AND (
		        s.id IN (SELECT m.staff_id FROM practice_memberships m
		                  WHERE m.practice_id = (SELECT practice_id FROM superbills WHERE id = $1) AND 'doula' = ANY(m.roles))
		     OR s.id IN (SELECT v.staff_id FROM visits v WHERE v.engagement_id = $2))
		  ORDER BY s.name, s.id`, superbillID, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	doulas := []DoulaOption{}
	for rows.Next() {
		var d DoulaOption
		if err := rows.Scan(&d.StaffID, &d.Name); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		doulas = append(doulas, d)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return doulas, wrap(rows.Err())
}

// GetHandler reads one Superbill with its lines.
func GetHandler() apierr.Endpoint[DraftView] {
	return staffauth.HandlerOf(func(w apierr.Reply[DraftView], r *http.Request, c staffauth.Call) {
		if _, ok := resolveDraft(w, r, c); !ok {
			return
		}
		view, err := loadView(r.Context(), c.Tx, c.ID("superbillId"))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusOK, view)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Superbill", "superbillId"))
}

const (
	summaryScope = `SELECT s.id, s.status::text, s.reference, s.created_at, s.issued_at, s.voided_at, s.void_reason,
	       count(l.id)::int, COALESCE(sum(l.charge_cents), 0)::bigint
	  FROM superbills s LEFT JOIN superbill_lines l ON l.superbill_id = s.id
	 WHERE s.engagement_id = $1`
	newestFirst = `GROUP BY s.id ORDER BY s.created_at DESC, s.id DESC`
)

// listSummaries runs a query built from summaryScope and reads each row as a
// Summary: the one place an Engagement's Superbills are summed and counted,
// for Staff and for the Client.
func listSummaries(ctx context.Context, tx *sql.Tx, query string, args ...any) ([]Summary, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	items := []Summary{}
	for rows.Next() {
		var s Summary
		if err := rows.Scan(&s.SuperbillID, &s.Status, &s.Reference, &s.CreatedAt, &s.IssuedAt, &s.VoidedAt, &s.VoidReason, &s.LineCount, &s.TotalCents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		items = append(items, s)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return items, wrap(rows.Err())
}

// ListHandler lists an Engagement's Superbills, newest first.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		items, err := listSummaries(r.Context(), c.Tx, summaryScope+` AND s.practice_id = $2 `+newestFirst, c.EngagementID, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		resp := ListResponse{Items: items}
		standing, ok := standingOrFail(r.Context(), w, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: standingOrFail already wrote the failure response, reached only on a DB failure
			return
		}
		resp.AmountPaidCents, resp.IssuedChargesCents, resp.OutOfDate = standing.AmountPaidCents, standing.IssuedChargesCents, standing.OutOfDate()
		w.JSON(http.StatusOK, resp)
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// DeleteHandler deletes a draft.
func DeleteHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		status, ok := resolveDraft(w, r, c)
		if !ok {
			return
		}
		if status != StatusDraft {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNotADraft, nil)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(), `DELETE FROM superbills WHERE id = $1`, c.ID("superbillId")); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionSuperbillDraftDeleted, jsontext.Value(`{}`), activity.About(activity.DiffKeySuperbillID, c.ID("superbillId"))); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Superbill", "superbillId"))
}

// PutLinesHandler replaces a draft's lines with the ones sent, and its choices
// about what else it prints.
func PutLinesHandler() apierr.Endpoint[DraftView] {
	return staffauth.HandlerOf(func(w apierr.Reply[DraftView], r *http.Request, c staffauth.Call) {
		var req ReplaceLinesRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		ctx, tx := r.Context(), c.Tx
		today, err := PracticeToday(ctx, tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !checkLines(w, req.Lines, today) {
			return
		}
		if !lockedDraft(w, r, c, MsgNotADraft) {
			return
		}
		superbillID := c.ID("superbillId")
		if !checkReferences(w, r, c, superbillID, req.Lines) {
			return
		}
		paid, err := AmountPaidCents(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if _, ok := chosenContractPrice(ctx, w, tx, c.EngagementID, req.IncludeContractPrice, paid); !ok {
			return
		}
		postpartum := hasPostpartumLine(req.Lines)
		if _, err := tx.ExecContext(ctx,
			`UPDATE superbills SET include_contract_price = $2, include_hours = $3,
			        include_birth_date = $4 AND EXISTS (SELECT 1 FROM engagements e WHERE e.id = superbills.engagement_id AND e.birth_outcome = 'live_birth')
			  WHERE id = $1`,
			superbillID, req.IncludeContractPrice, req.IncludeHours && postpartum, req.IncludeBirthDate && postpartum); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM superbill_lines WHERE superbill_id = $1`, superbillID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := insertLines(ctx, tx, c.PracticeID, superbillID, withUnits(req.Lines)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(ctx, w, tx, superbillID)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Superbill", "superbillId"))
}

// writeView answers 200 with the Superbill as Staff read it.
func writeView(ctx context.Context, w apierr.Reply[DraftView], tx *sql.Tx, superbillID string) {
	view, err := loadView(ctx, tx, superbillID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.JSON(http.StatusOK, view)
}

func withUnits(lines []LineRequest) []LineRequest {
	out := make([]LineRequest, len(lines))
	for i, l := range lines {
		if l.Units == nil {
			u := UnitsFromMinutes(l.ProcedureCode, l.Minutes)
			l.Units = &u
		}
		out[i] = l
	}
	return out
}

// checkReferences refuses a line whose Visit is not on this Engagement, is not
// over, or is already on a Claim or another Superbill that is not void, and one
// whose doula is not a member of this Practice.
func checkReferences(w http.ResponseWriter, r *http.Request, c staffauth.Call, superbillID string, lines []LineRequest) bool {
	for i, l := range lines {
		if l.VisitID != nil {
			var times visitTimes
			err := c.Tx.QueryRowContext(r.Context(),
				`SELECT `+visitTimesColumns+` FROM visits v WHERE v.id = $1 AND v.engagement_id = $2`, *l.VisitID, c.EngagementID,
			).Scan(&times.start, &times.minutes, &times.plannedEnd)
			if errors.Is(err, sql.ErrNoRows) {
				lineError(w, i, "visitId", "Choose a Visit on this Engagement")
				return false
			}
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return false
			}
			if !times.given(clock.Now(r.Context())) {
				refuse(w, MsgVisitNotOver, lineKey(i, "visitId"), detailVisitNotOver)
				return false
			}
			var elsewhere bool
			if err := c.Tx.QueryRowContext(r.Context(),
				`SELECT EXISTS (SELECT 1 FROM superbill_lines WHERE visit_id = $1 AND live AND superbill_id <> $2)`, *l.VisitID, superbillID,
			).Scan(&elsewhere); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return false
			}
			if elsewhere {
				apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgVisitOnAnotherSuperbill,
					map[string]string{lineKey(i, "visitId"): "This Visit is already on another Superbill"})
				return false
			}
			var onClaim bool
			if err := c.Tx.QueryRowContext(r.Context(),
				`SELECT EXISTS (SELECT 1 FROM visit_billing_claims WHERE visit_id = $1 AND kind = 'claim')`, *l.VisitID,
			).Scan(&onClaim); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return false
			}
			if onClaim {
				apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgVisitOnAClaim,
					map[string]string{lineKey(i, "visitId"): "This Visit is already on a Claim"})
				return false
			}
		}
		if l.StaffID != nil {
			var member bool
			if err := c.Tx.QueryRowContext(r.Context(),
				`SELECT EXISTS (SELECT 1 FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2)
				     OR EXISTS (SELECT 1 FROM visits WHERE engagement_id = $3 AND staff_id = $2)`, c.PracticeID, *l.StaffID, c.EngagementID,
			).Scan(&member); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return false
			}
			if !member {
				lineError(w, i, "staffId", "Choose a Doula at this Practice")
				return false
			}
		}
	}
	return true
}
