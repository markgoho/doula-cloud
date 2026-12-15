package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visit"
)

// billablePayer is the rates-file payer a Payer period bills to: the
// jurisdiction's Medicaid payer, or the Managed Care plan the period names.
// A payer with no clearinghouse id cannot be sent to.
func billablePayer(f payerrates.File, kind, jurisdiction, plan string) (payerrates.Payer, bool) {
	var p payerrates.Payer
	var ok bool
	switch kind {
	case "medicaid_ffs":
		p, ok = f.Medicaid(jurisdiction)
	case "medicaid_managed_care":
		p, ok = f.Payer(plan)
	}
	return p, ok && p.Clearinghouse != nil
}

type periodRow struct {
	id, kind, jurisdiction, plan string
	confirmed                    bool
}

func periodOn(ctx context.Context, tx *sql.Tx, engagementID, date string) (periodRow, bool, error) {
	var p periodRow
	var jurisdiction, plan sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT id, kind, jurisdiction, plan, confirmed_by_check_id IS NOT NULL FROM payer_periods
		  WHERE engagement_id = $1 AND effective_from <= $2::date AND (effective_to IS NULL OR effective_to >= $2::date)`,
		engagementID, date).Scan(&p.id, &p.kind, &jurisdiction, &plan, &p.confirmed)
	if errors.Is(err, sql.ErrNoRows) {
		return periodRow{}, false, nil
	}
	p.jurisdiction, p.plan = jurisdiction.String, plan.String
	return p, err == nil, wrap(err)
}

type visitRow struct {
	id, staffID string
	at          time.Time
	npi         sql.NullString
	minutes     sql.NullInt32
}

type engagementFacts struct {
	kind    string
	endedOn *string
	zone    *time.Location
	place   string
}

func loadFacts(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) (engagementFacts, error) {
	var f engagementFacts
	if err := tx.QueryRowContext(ctx,
		`SELECT kind::text, pregnancy_ended_on::text FROM engagements WHERE id = $1`, engagementID).Scan(&f.kind, &f.endedOn); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	f.zone = zone
	billing, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	f.place = strings.TrimSpace(billing.AddressLocality)
	return f, nil
}

func serviceFor(f engagementFacts, at time.Time) string {
	if f.kind != "postpartum" && visit.DeriveType(at, f.endedOn, f.zone) == visit.TypeBirth {
		return serviceBirth
	}
	return serviceVisit
}

func isPostpartum(f engagementFacts, at time.Time) bool {
	return f.kind == "postpartum" || visit.DeriveType(at, f.endedOn, f.zone) == visit.TypePostpartum
}

// newLine is a line filled from the rates file for a Visit's date of service:
// the payer, service, code, modifiers, units, region, rate and limits in force
// on that date, kept on the line so a later change to the file never rewrites
// it.
func newLine(f engagementFacts, payer payerrates.Payer, period periodRow, v visitRow) (Line, bool) {
	service, ok := payer.Service(serviceFor(f, v.at))
	if !ok || len(service.Codes) == 0 {
		// coverage:ignore reason: a payer with a clearinghouse id (New York) lists both services, so only a rates-file edit reaches this
		return Line{}, false
	}
	date := v.at.In(f.zone).Format(time.DateOnly)
	program := payerrates.Must().ProgramOf(payer)
	region := ""
	if f.place != "" {
		region = payer.RegionFor(f.place)
	}
	l := Line{
		VisitID: v.id, ServiceDate: date, ServiceID: service.ID, ProcedureCode: service.Codes[0],
		Modifiers: append([]string{}, service.Modifiers...), Units: 1, PlaceOfService: placeHome,
		DiagnosisCode: diagnosisPrenatal, RenderingStaffID: v.staffID, PayerID: payer.ID, PayerName: payer.Name,
		Region: region, Limits: append([]payerrates.Limit{}, service.Limits...), programID: program.ID, periodID: period.id,
	}
	if service.ID == serviceBirth {
		l.PlaceOfService = placeHospital
	}
	if isPostpartum(f, v.at) {
		l.DiagnosisCode = diagnosisPostpartum
	}
	if f.place != "" {
		l.RegionPlace = &f.place
	}
	if v.npi.Valid {
		l.RenderingNPI = &v.npi.String
	}
	if v.minutes.Valid {
		m := int(v.minutes.Int32)
		l.Minutes = &m
	}
	if rate, ok := service.RateOn(region, date); ok {
		cents, from := rate.Cents, rate.EffectiveFrom
		l.RateCents, l.RateEffectiveFrom = &cents, &from
		l.ExpectedCents = &cents
	}
	return l, true
}

// PostHandler drafts a Claim from Visits on an Engagement. Only a structural
// fault refuses it (a Visit that is not here, is already on a Claim or a
// Superbill that is not void, or has no Payer or a Payer DoulaCloud cannot
// send to); everything else a Claim needs before it is sent comes back as a
// Problem, so a draft can wait for an enrollment (spec story 55).
func PostHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		var req CreateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		ids := slices.Compact(slices.Sorted(slices.Values(req.VisitIDs)))
		if len(ids) == 0 {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "visitIds", MsgPickVisits)
			return
		}
		if len(ids) > maxVisits {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "visitIds", MsgTooManyVisits)
			return
		}
		for _, id := range ids {
			if !staffauth.ParseUUID(w, "visit", id) {
				return
			}
		}
		ctx, tx := r.Context(), c.Tx
		if err := lockEngagement(ctx, tx, c.EngagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		lines, ok := draftLines(w, r, c, ids)
		if !ok {
			return
		}
		claimID, err := insertClaim(ctx, c, lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := recordActivity(ctx, c, activity.ActionClaimDrafted, map[string]any{diffClaimID: claimID, diffLineCount: len(lines)}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		view, err := loadView(ctx, tx, c.PracticeID, claimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		apierr.WriteJSON(w, http.StatusCreated, view)
	}, staffauth.EngagementReach("engagement not found"))
}

func draftLines(w http.ResponseWriter, r *http.Request, c staffauth.Call, ids []string) ([]Line, bool) {
	ctx, tx := r.Context(), c.Tx
	facts, err := loadFacts(ctx, tx, c.PracticeID, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return nil, false
	}
	file := payerrates.Must()
	var lines []Line
	payerID := ""
	for _, id := range ids {
		v := visitRow{id: id}
		err := tx.QueryRowContext(ctx,
			`SELECT v.staff_id, COALESCE(v.started_at, v.scheduled_at, v.created_at), s.npi, v.duration_minutes
			   FROM visits v JOIN staff s ON s.id = v.staff_id WHERE v.id = $1 AND v.engagement_id = $2`,
			id, c.EngagementID).Scan(&v.staffID, &v.at, &v.npi, &v.minutes)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "visitIds", MsgVisitNotHere)
			return nil, false
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		}
		if !c.Reader.IsOwnerOrAdmin() && v.staffID != c.StaffID {
			apierr.WriteError(w, MsgOwnVisitsOnly, http.StatusForbidden)
			return nil, false
		}
		var billed bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM visit_billing_claims WHERE visit_id = $1)`, id).Scan(&billed); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		}
		if billed {
			refuse(w, MsgAlreadyBilled)
			return nil, false
		}
		date := v.at.In(facts.zone).Format(time.DateOnly)
		period, found, err := periodOn(ctx, tx, c.EngagementID, date)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		}
		if !found {
			refuse(w, MsgNoPayer)
			return nil, false
		}
		payer, ok := billablePayer(file, period.kind, period.jurisdiction, period.plan)
		var line Line
		if ok {
			line, ok = newLine(facts, payer, period, v)
		}
		if !ok {
			refuse(w, MsgPayerNotBillable)
			return nil, false
		}
		if payerID != "" && payerID != payer.ID {
			refuse(w, MsgTwoPayers)
			return nil, false
		}
		payerID = payer.ID
		lines = append(lines, line)
	}
	slices.SortStableFunc(lines, func(a, b Line) int { return strings.Compare(a.ServiceDate, b.ServiceDate) })
	return lines, true
}

func insertClaim(ctx context.Context, c staffauth.Call, lines []Line) (string, error) {
	tx := c.Tx
	var claimID, versionID string
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO claims (practice_id, engagement_id, created_by) VALUES ($1, $2, $3) RETURNING id`,
		c.PracticeID, c.EngagementID, c.StaffID).Scan(&claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	pcn, err := newPCN()
	if err != nil {
		// coverage:ignore reason: crypto/rand does not fail on a working system
		return "", err
	}
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, created_by)
		 VALUES ($1, $2, 1, $3, $4, $5) RETURNING id`,
		c.PracticeID, claimID, FrequencyOriginal, pcn, c.StaffID).Scan(&versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	for i, l := range lines {
		modifiers, _ := json.Marshal(l.Modifiers)
		limits, _ := json.Marshal(l.Limits)
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO claim_visits (practice_id, claim_id, visit_id) VALUES ($1, $2, $3)`, c.PracticeID, claimID, l.VisitID); err != nil {
			// coverage:ignore reason: the Visit was checked free under the Engagement's lock, so only a DB failure reaches this
			return "", wrap(err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id,
			        service_id, procedure_code, modifiers, units, place_of_service, diagnosis_code, rendering_staff_id, rendering_npi,
			        minutes, region, region_place, rate_cents, expected_cents, rate_effective_from, limits)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
			c.PracticeID, versionID, i, l.VisitID, l.ServiceDate, l.PayerID, l.programID, l.periodID, l.ServiceID, l.ProcedureCode,
			modifiers, l.Units, l.PlaceOfService, l.DiagnosisCode, l.RenderingStaffID, l.RenderingNPI, l.Minutes, l.Region, l.RegionPlace,
			l.RateCents, l.ExpectedCents, l.RateEffectiveFrom, limits); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", wrap(err)
		}
	}
	return claimID, nil
}

func practiceToday(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	return clock.Now(ctx).In(zone).Format(time.DateOnly), nil
}
