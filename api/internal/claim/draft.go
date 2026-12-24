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
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visit"
)

// billablePayer is the rates-file payer a Payer period bills to: the
// jurisdiction's Medicaid payer, or the Managed Care plan the period names.
// One the file says is not Billable cannot be sent to.
func billablePayer(f payerrates.File, kind, jurisdiction, plan string) (payerrates.Payer, bool) {
	var p payerrates.Payer
	var ok bool
	switch kind {
	case "medicaid_ffs":
		p, ok = f.Medicaid(jurisdiction)
	case "medicaid_managed_care":
		p, ok = f.Payer(plan)
	}
	return p, ok && f.Billable(p)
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
	id, staffID  string
	loginDeleted bool
	npi          sql.NullString
	moment       visit.Moment
	// hasStart is false where nobody recorded or scheduled when it began, so
	// moment.Start is only when it was logged.
	hasStart bool
	place    *visit.Place
}

type engagementFacts struct {
	kind    engagementkind.Kind
	endedOn *string
	zone    *time.Location
	zip     string
}

func loadFacts(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) (engagementFacts, error) {
	var f engagementFacts
	var postalCode sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT e.kind::text, e.pregnancy_ended_on::text, c.address_postal_code
		   FROM engagements e JOIN clients c ON c.id = e.client_id WHERE e.id = $1`, engagementID).Scan(&f.kind, &f.endedOn, &postalCode); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	f.zip = payerrates.ZIP5(postalCode.String)
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	f.zone = zone
	return f, nil
}

// newLine is a line filled from the rates file for a Visit's date of service:
// the payer, service, code, modifiers, units, region, rate and limits in force
// on that date. The region and rate follow the Client's ZIP until the version
// is sent (Line.price), and then never change.
func newLine(f engagementFacts, payer payerrates.Payer, period periodRow, v visitRow, b billed) (Line, bool) {
	service, ok := payer.Service(string(b.service))
	if !ok || len(service.Codes) == 0 {
		// coverage:ignore reason: a payer with a clearinghouse id (New York) lists both services, so only a rates-file edit reaches this
		return Line{}, false
	}
	place, ok := payer.PlaceFor(string(b.place))
	if !ok {
		// coverage:ignore reason: TestEveryPayerAClaimReachesTakesEveryPlace holds the rates file to all of them
		return Line{}, false
	}
	program := payerrates.Must().ProgramOf(payer)
	l := Line{
		VisitID: v.id, ServiceDate: b.date, ServiceID: ServiceID(service.ID), ProcedureCode: service.Codes[0],
		Modifiers: slices.Concat([]string{}, service.Modifiers, place.Modifiers), Units: 1, PlaceOfService: place.Code,
		DiagnosisCode: b.diagnosis, RenderingStaffID: v.staffID, PayerID: payer.ID, PayerName: payer.Name,
		Minutes: v.moment.Minutes, Limits: append([]payerrates.Limit{}, service.Limits...), programID: program.ID, periodID: period.id,
	}
	if v.npi.Valid {
		l.RenderingNPI = &v.npi.String
	}
	l.price(payer, f.zip)
	return l, true
}

// PostHandler drafts a Claim from Visits on an Engagement. Only a structural
// fault refuses it (a Visit that is not here, is already on a Claim or a
// Superbill that is not void, does not say what it bills as, or has no Payer
// or a Payer DoulaCloud cannot send to); everything else a Claim needs before it is sent comes back as a
// Problem, so a draft can wait for an enrollment (spec story 55).
func PostHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		if !clientstanding.ActDraftClaim.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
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
		lines, ok := draftLines(w, r, c, ids, "")
		if !ok {
			return
		}
		claimID, err := insertClaim(ctx, c, lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimDrafted, map[string]any{diffClaimID: claimID, diffLineCount: len(lines)}); err != nil {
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
		w.JSON(http.StatusCreated, view.forReader(ctx))
	}, staffauth.EngagementReach("engagement not found"))
}

// draftLines fills a line from each Visit, writing the refusal itself. leaving
// is the Claim the Visits are about to come off, empty where there is none.
func draftLines(w http.ResponseWriter, r *http.Request, c staffauth.Call, ids []string, leaving string) ([]Line, bool) {
	ctx, tx := r.Context(), c.Tx
	facts, err := loadFacts(ctx, tx, c.PracticeID, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return nil, false
	}
	var lines []Line
	payerID := ""
	for _, id := range ids {
		v, err := loadVisit(ctx, tx, c.EngagementID, id)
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
		if !v.moment.Given(clock.Now(ctx)) {
			refuse(w, MsgVisitNotYet)
			return nil, false
		}
		var billed bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM visit_billing_claims WHERE visit_id = $1 AND record_id::text <> $2)`, id, leaving).Scan(&billed); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		}
		if billed {
			refuse(w, MsgAlreadyBilled)
			return nil, false
		}
		line, refusal, err := fillLine(ctx, tx, facts, c.EngagementID, v)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		}
		if refusal != "" {
			refuse(w, refusal)
			return nil, false
		}
		if payerID != "" && payerID != line.PayerID {
			refuse(w, MsgTwoPayers)
			return nil, false
		}
		payerID = line.PayerID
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
		modifiers, limits := l.encoded()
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
	if err := carryAttestations(ctx, tx, versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", err
	}
	return claimID, nil
}

func (l Line) encoded() (modifiers, limits []byte) {
	modifiers, _ = json.Marshal(l.Modifiers)
	limits, _ = json.Marshal(l.Limits)
	return modifiers, limits
}
