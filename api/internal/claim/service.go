package claim

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visit"
)

// MsgOtherPayer refuses to fill a line again from a Visit another Payer now covers.
const MsgOtherPayer = "Another Payer covers this Visit now, so it goes on a Claim to that Payer"

type billed struct {
	service   ServiceID
	date      string
	diagnosis string
	place     visit.Place
}

func typeOf(f engagementFacts, m visit.Moment) visit.Type {
	if f.kind == "postpartum" && m.Recorded == nil {
		return visit.TypePostpartum
	}
	return visit.DeriveType(m, f.endedOn, f.zone)
}

// settle never guesses: a Visit whose record does not say what it bills as
// gets the reason instead (#3870).
func settle(f engagementFacts, v visitRow) (billed, ReasonCode) {
	m := v.moment
	if !v.hasStart {
		return billed{date: m.StartDay(f.zone)}, ReasonNoStart
	}
	t := typeOf(f, m)
	b := billed{service: serviceVisit, date: m.ServiceDay(t, f.endedOn, f.zone), diagnosis: diagnosisPrenatal}
	if t == visit.TypePostpartum {
		b.diagnosis = diagnosisPostpartum
	}
	if v.place != nil {
		b.place = *v.place
	}
	couldBeBirth := t == visit.TypeBirth || m.Recorded == nil && f.kind != "postpartum"
	if couldBeBirth && m.Minutes == nil && couldReachBirth(f, m) {
		return b, ReasonNoLength
	}
	if t == visit.TypeBirth {
		b.service = serviceBirth
		switch {
		case f.endedOn == nil:
			return b, ReasonNoBirthDay
		case b.date != *f.endedOn:
			return b, ReasonNotBirthDay
		}
	}
	if v.place == nil {
		return b, ReasonNoPlace
	}
	return b, ""
}

func couldReachBirth(f engagementFacts, m visit.Moment) bool {
	if f.endedOn == nil {
		return false
	}
	start, _ := time.Parse(time.DateOnly, m.StartDay(f.zone))
	return m.StartDay(f.zone) < *f.endedOn && start.AddDate(0, 0, visit.MaxDays).Format(time.DateOnly) >= *f.endedOn
}

const visitMoment = `COALESCE(v.started_at, v.scheduled_at) IS NOT NULL, COALESCE(v.started_at, v.scheduled_at, v.created_at), v.duration_minutes, v.recorded_type, v.scheduled_end_at, v.place`

func loadVisit(ctx context.Context, tx *sql.Tx, engagementID, visitID string) (visitRow, error) {
	v := visitRow{id: visitID}
	err := tx.QueryRowContext(ctx, `SELECT v.staff_id, s.id IS NULL AND filed.npi IS NULL, COALESCE(s.npi, filed.npi), `+visitMoment+`
		   FROM visits v LEFT JOIN staff s ON s.id = v.staff_id AND s.deleted_at IS NULL`+visitFiledAs+`WHERE v.id = $1 AND v.engagement_id = $2`, visitID, engagementID,
	).Scan(&v.staffID, &v.loginDeleted, &v.npi, &v.hasStart, &v.moment.Start, &v.moment.Minutes, &v.moment.Recorded, &v.moment.PlannedEnd, &v.place)
	return v, err //nolint:wrapcheck // the caller tells a missing Visit from a failure
}

func fillLine(ctx context.Context, tx *sql.Tx, f engagementFacts, engagementID string, v visitRow) (Line, string, error) {
	if v.loginDeleted {
		return Line{}, reasonWords[ReasonLoginDeleted], nil
	}
	b, reason := settle(f, v)
	if reason != "" {
		return Line{}, reasonWords[reason], nil
	}
	period, found, err := periodOn(ctx, tx, engagementID, b.date)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Line{}, "", err
	}
	if !found {
		return Line{}, MsgNoPayer, nil
	}
	payer, ok := billablePayer(payerrates.Must(), period.kind, period.jurisdiction, period.plan)
	if !ok {
		return Line{}, MsgPayerNotBillable, nil
	}
	line, ok := newLine(f, payer, period, v, b)
	if !ok {
		// coverage:ignore reason: a payer with a clearinghouse id (New York) lists both services, so only a rates-file edit reaches this
		return Line{}, MsgPayerNotBillable, nil
	}
	return line, "", nil
}

func factsAndVisits(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) (engagementFacts, []visitFound, error) {
	f, err := loadFacts(ctx, tx, practiceID, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, nil, err
	}
	all, err := loadVisitRows(ctx, tx, engagementID)
	return f, all, err
}

func checkVisits(ctx context.Context, tx *sql.Tx, practiceID string, v View, res *Result) error {
	f, all, err := factsAndVisits(ctx, tx, practiceID, v.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for i := range v.Lines {
		l := &v.Lines[i]
		if isNotOver(ctx, all, l.VisitID) {
			res.add(string(ReasonNotYet), reasonWords[ReasonNotYet], l.LineID)
			continue
		}
		at := slices.IndexFunc(all, func(o visitFound) bool { return o.opt.VisitID == l.VisitID })
		if at >= 0 && !l.loginDeleted {
			checkVisit(res, f, all, all[at].row, l, v.isCorrection())
		}
	}
	return nil
}

func isNotOver(ctx context.Context, visits []visitFound, visitID string) bool {
	return slices.ContainsFunc(visits, func(o visitFound) bool {
		return o.opt.VisitID == visitID && !o.row.moment.Given(clock.Now(ctx))
	})
}

func checkVisit(res *Result, f engagementFacts, all []visitFound, row visitRow, l *Line, isCorrection bool) {
	now, reason := settle(f, row)
	if reason != "" {
		res.add(string(reason), reasonWords[reason], l.LineID)
		return
	}
	if l.next != nil {
		return
	}
	payer, _ := payerrates.Must().Payer(l.PayerID)
	fresh, ok := newLine(f, payer, periodRow{}, row, now)
	if !ok {
		// coverage:ignore reason: a line's payer lists both services and every place, so only a rates-file edit reaches this
		return
	}
	agrees := isCorrection || (fresh.DiagnosisCode == l.DiagnosisCode && fresh.PlaceOfService == l.PlaceOfService && slices.Equal(fresh.Modifiers, l.Modifiers))
	if fresh.ServiceID != l.ServiceID || fresh.ServiceDate != l.ServiceDate || !agrees {
		res.add(CodeVisitChanged, "The Visit now bills as "+fresh.words()+". Update this line from the Visit", l.LineID)
		return
	}
	checkPlace(res, payer, now, l)
	if l.ServiceID != serviceBirth {
		return
	}
	births := 0
	for _, o := range all {
		if o.row.staffID == row.staffID && typeOf(f, o.row.moment) == visit.TypeBirth {
			births++
		}
	}
	if births > 1 {
		res.add(CodeBirthUnclear, fmt.Sprintf("%d Visits by %s have the type Birth, and a pregnancy has one. Change the type of the others under Visits", births, l.RenderingName), l.LineID)
	}
	if start := row.moment.StartDay(f.zone); start != l.ServiceDate {
		res.Warnings = append(res.Warnings, "The birth Visit started on "+friendlyDay(start)+", and its line carries the day of the birth, "+friendlyDay(l.ServiceDate))
	}
}

// RefillLineHandler fills one line of a draft again from its Visit as it
// stands now, so a Visit whose type, start or length was corrected after the
// draft does not leave a wrong service or date on the Claim. A birth
// attestation given for what the line said before is taken off with it. A line
// that already agrees with its Visit is left as it is.
func RefillLineHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		view, line, ok := lockedLine(ctx, w, c)
		if !ok {
			return
		}
		if view.Status != StatusDraft || view.FrequencyCode == FrequencyVoid {
			refuse(w, MsgNotADraft)
			return
		}
		if line.next != nil {
			refuse(w, MsgOtherPayer)
			return
		}
		if slices.ContainsFunc(view.Problems, func(p Problem) bool { return p.LineID == line.LineID && p.Code == CodeVisitChanged }) &&
			!refill(ctx, w, c, view, line) {
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"), staffauth.PathID("line", "lineId"))
}

func refill(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, was Line) bool {
	facts, err := loadFacts(ctx, c.Tx, c.PracticeID, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if view.ClaimStatus.reach.held && was.RegionPlace != nil {
		facts.zip = *was.RegionPlace
	}
	v, err := loadVisit(ctx, c.Tx, c.EngagementID, was.VisitID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	now, refusal, err := fillLine(ctx, c.Tx, facts, c.EngagementID, v)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if refusal != "" {
		refuse(w, refusal)
		return false
	}
	if view.ClaimStatus.reach.held {
		now.periodID = was.periodID
	}
	modifiers, limits := now.encoded()
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE claim_lines SET service_date = $2, payer_period_id = $3, service_id = $4, procedure_code = $5, modifiers = $6, units = $7,
		        place_of_service = $8, diagnosis_code = $9, region = $10, region_place = $11, rate_cents = $12, expected_cents = $13,
		        rate_effective_from = $14, limits = $15, practitioner_attested_by = NULL, practitioner_attested_at = NULL
		  WHERE id = $1`,
		was.LineID, now.ServiceDate, now.periodID, now.ServiceID, now.ProcedureCode, modifiers, now.Units, now.PlaceOfService, now.DiagnosisCode,
		now.Region, now.RegionPlace, now.RateCents, now.ExpectedCents, now.RateEffectiveFrom, limits); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if err := carryAttestations(ctx, c.Tx, view.VersionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimLineChanged,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffLineID: was.LineID, diffField: "visit",
			diffFrom: was.words(), "to": now.words()}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	return true
}

func (l Line) words() string {
	return strings.Join(append([]string{l.ProcedureCode}, l.Modifiers...), " ") + ", " + l.DiagnosisCode + ", on " + friendlyDay(l.ServiceDate) +
		", place " + l.PlaceOfService
}

func checkPlace(res *Result, payer payerrates.Payer, now billed, l *Line) {
	place, _ := payer.PlaceFor(string(now.place))
	if slices.Contains(place.NotFor, string(now.service)) {
		res.add(CodePlaceNotPaid, place.Because, l.LineID)
		return
	}
	if place.Warning != "" && !slices.Contains(res.Warnings, place.Warning) {
		res.Warnings = append(res.Warnings, place.Warning)
	}
}
