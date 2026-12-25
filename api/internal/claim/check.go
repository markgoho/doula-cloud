package claim

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/superbill"
)

// The codes a Problem carries. A Claim is sent only when it has none.
const (
	CodeAgreementRequired       = "claims_agreement_required"
	CodeEnrollmentNotLive       = "enrollment_not_live"
	CodeRemittanceNotLive       = "remittance_not_live"
	CodeNoPayer                 = "no_payer"
	CodePayerChanged            = "payer_changed"
	CodePayerNotConfirmed       = "payer_not_confirmed"
	CodePayerNotCovered         = "payer_not_covered"
	CodePayerUnsupported        = "payer_unsupported"
	CodeRenderingNPIMissing     = "rendering_npi_missing"
	CodeClientZIPMissing        = "client_zip_missing"
	CodeClientAddressMissing    = "client_address_missing"
	CodeBillingDetailsMissing   = "billing_details_missing"
	CodeNoRate                  = "no_rate"
	CodeNoCharge                = "no_charge"
	CodeNoDuration              = "no_duration"
	CodeUnderMinimum            = "under_minimum"
	CodeLimitExceeded           = "limit_exceeded"
	CodeBirthAttestationNeeded  = "birth_attestation_missing"
	CodeVisitChanged            = "visit_changed"
	CodeBirthUnclear            = "birth_unclear"
	CodePlaceNotPaid            = "place_not_paid"
	CodeExceptionNeeded         = "exception_needed"
	CodeRecommendationNeeded    = "recommendation_needed"
	CodeTelehealthConsentNeeded = "telehealth_consent_needed"
	CodeLoginDeleted            = "login_deleted"
	CodeVisitStillPaid          = "visit_still_paid"
	codeDoulaPrefix             = "doula_"

	pregnancyWindowDays = 300
)

// Result is what Check finds: the refusals the send gives, the warnings it
// shows, and the lines with their filing deadline filled in.
type Result struct {
	Lines             []Line
	Problems          []Problem
	Warnings          []string
	EnrollmentPending bool
}

// serviceWords is what one of a service is called in a refusal.
var serviceWords = map[ServiceID]string{serviceVisit: "perinatal visit", serviceBirth: "birth"}

// Check is every refusal a Claim must clear before it is sent, derived on
// each read and never stored: the Practice's agreement, the Payer in force on
// each date (confirmed by an Eligibility check), a live claims enrollment on
// the day it is sent where the Payer needs one, a live remittance enrollment,
// each rendering Doula's Program enrollment on the date of service, that
// Doula's Certification Statement and the group's own on the day it is sent and
// on the date of service where the Payer asks for one, the Practice's charge for each service, what each line's Visit bills as now, the minimum duration, the count limits across the Client's Engagements for
// the pregnancy, and the birth attestation where the Payer asks for one. A limit the rates file cannot
// model is a warning, never a refusal. The send (#3474) calls it and refuses
// while Problems is not empty.
func Check(ctx context.Context, tx *sql.Tx, practiceID, claimID string) (Result, error) {
	v, err := loadView(ctx, tx, practiceID, claimID)
	if err != nil {
		return Result{}, err
	}
	return Result{Lines: v.Lines, Problems: v.Problems, Warnings: v.Warnings, EnrollmentPending: v.EnrollmentPending}, nil
}

func check(ctx context.Context, tx *sql.Tx, practiceID string, v View) (Result, error) {
	res := Result{Lines: v.Lines, Problems: []Problem{}, Warnings: []string{}}
	today, err := superbill.PracticeToday(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return res, wrap(err)
	}
	if err := claimsagreement.RequireClaimsAgreement(ctx, tx, practiceID); err != nil {
		if !errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, wrap(err)
		}
		res.add(CodeAgreementRequired, "The business associate agreement has not been accepted", "")
	}
	if len(v.Lines) == 0 {
		return res, nil
	}
	if err := checkParties(ctx, tx, practiceID, v, &res); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return res, err
	}
	file := payerrates.Must()
	first := v.Lines[0]
	payer, _ := file.Payer(first.PayerID)
	live, err := payerenrollment.ReadyOn(ctx, tx, practiceID, payer, clearinghouse.TransactionClaims, today)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return res, wrap(err)
	}
	if !live {
		res.EnrollmentPending = true
		res.add(CodeEnrollmentNotLive, "Your Practice has no live claims enrollment with "+payer.Name+" yet", "")
	}
	if v.FrequencyCode != FrequencyVoid {
		if err := checkRemittance(ctx, tx, practiceID, payer, today, &res); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, err
		}
	}
	res.Warnings = append(res.Warnings, uncountedLimits(file.ProgramOf(payer))...)
	if v.Status == StatusDraft && v.FrequencyCode != FrequencyVoid {
		if err := checkVisits(ctx, tx, practiceID, v, &res); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, err
		}
	}
	if v.FrequencyCode != FrequencyVoid {
		if err := checkRecommendation(ctx, tx, v.EngagementID, payer, &res); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, err
		}
		if err := checkTelehealthConsent(ctx, tx, v.EngagementID, &res); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, err
		}
	}
	for i := range res.Lines {
		if err := checkLine(ctx, tx, practiceID, v, &res, i, today); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return res, err
		}
	}
	return res, nil
}

// uncountedLimits is what a program limits and the check does not count.
func uncountedLimits(program payerrates.Payer) []string {
	texts := make([]string, 0, len(program.Unmodeled))
	for _, u := range program.Unmodeled {
		texts = append(texts, u.Text)
	}
	return texts
}

// checkParties refuses a Claim that could not name the Practice or the Client
// in full: the clearinghouse takes none with a blank in either.
func checkParties(ctx context.Context, tx *sql.Tx, practiceID string, v View, res *Result) error {
	billing, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if missing := payerenrollment.Missing(billing); len(missing) > 0 {
		res.add(CodeBillingDetailsMissing, "Billing details needed: "+strings.Join(missing, ", ")+". An Owner or Admin adds them in Settings, Billing details", "")
	}
	missing, err := client.ClaimAddressGaps(ctx, tx, v.ClaimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if len(missing) > 0 {
		res.add(CodeClientAddressMissing, "Client address needed: "+strings.Join(missing, ", "), "")
	}
	return nil
}

// checkRemittance refuses a Claim whose payment could not come back here: only
// a live remittance enrollment brings the 835 that marks a Claim paid and shows
// what the payer left out. The send lets it through on the sender's statement.
func checkRemittance(ctx context.Context, tx *sql.Tx, practiceID string, payer payerrates.Payer, today string, res *Result) error {
	ready, err := payerenrollment.ReadyOn(ctx, tx, practiceID, payer, clearinghouse.TransactionRemittance, today)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if !ready {
		res.Problems = append(res.Problems, Problem{Code: CodeRemittanceNotLive, Overridable: true,
			Text: "Your Practice has no live remittance enrollment with " + payer.Name + ", so payment details will not come back to DoulaCloud"})
	}
	return nil
}

func (r *Result) add(code, text, lineID string) {
	r.Problems = append(r.Problems, Problem{Code: code, Text: text, LineID: lineID})
}

func checkLine(ctx context.Context, tx *sql.Tx, practiceID string, v View, res *Result, at int, today string) error {
	l := &res.Lines[at]
	file := payerrates.Must()
	payer, _ := file.Payer(l.PayerID)
	if err := checkPayer(ctx, tx, res, v.EngagementID, l, payer); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if l.loginDeleted {
		if v.FrequencyCode != FrequencyVoid {
			res.add(CodeLoginDeleted, reasonWords[ReasonLoginDeleted], l.LineID)
		}
	} else if err := checkDoula(ctx, tx, practiceID, res, l, payer, today, v.FrequencyCode != FrequencyVoid); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if v.FrequencyCode != FrequencyVoid {
		if l.PaidOnClaimID != nil {
			res.add(CodeVisitStillPaid, MsgVisitStillPaid, l.LineID)
		}
	}
	checkPrice(res, l, payer)
	checkCharge(res, l, payer, amountsClosed(ctx))
	if err := checkLimits(ctx, tx, practiceID, v, res, l, payer); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if l.AsksAttestation && l.AttestedAt == nil && !l.loginDeleted {
		res.add(CodeBirthAttestationNeeded, l.attestationMissing(), l.LineID)
	}
	if by, ok := payer.Filing.TimelyBy(l.ServiceDate); ok {
		days := daysBetween(today, by)
		l.TimelyBy, l.DaysLeft = &by, &days
	}
	return nil
}

func checkDoula(ctx context.Context, tx *sql.Tx, practiceID string, res *Result, l *Line, payer payerrates.Payer, today string, asksToPay bool) error {
	npi := ""
	if l.RenderingNPI != nil {
		npi = *l.RenderingNPI
	}
	ready, err := programenrollment.Ready(ctx, tx, practiceID, l.RenderingStaffID, npi, l.PayerID, l.ServiceDate, today)
	switch {
	case errors.Is(err, programenrollment.ErrUnknownProgram):
		res.add(CodePayerUnsupported, payer.Name+" is not a program DoulaCloud can send Claims to", l.LineID)
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	default:
		res.addDoulaReasons(l, payer, ready.Reasons, asksToPay)
	}
	if l.RenderingNPI == nil {
		res.add(CodeRenderingNPIMissing, l.npiMissing(), l.LineID)
	}
	return nil
}

func checkPayer(ctx context.Context, tx *sql.Tx, res *Result, engagementID string, l *Line, payer payerrates.Payer) error {
	if l.next != nil {
		res.add(CodePayerChanged, "Payer on "+friendlyDay(l.nextDate)+": "+l.next.Name, l.LineID)
		return nil
	}
	period, found, err := periodOn(ctx, tx, engagementID, l.ServiceDate)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	date := friendlyDay(l.ServiceDate)
	if !found {
		res.add(CodeNoPayer, "No Payer covers "+date+" any more", l.LineID)
		return nil
	}
	now, ok := billablePayer(payerrates.Must(), period.kind, period.jurisdiction, period.plan)
	if !ok {
		res.add(CodePayerChanged, "DoulaCloud cannot send Claims to the Payer for "+date+" yet", l.LineID)
		return nil
	}
	if now.ID != l.PayerID {
		return nil
	}
	if period.confirmed {
		return nil
	}
	var outcome sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT outcome FROM eligibility_checks WHERE payer_period_id = $1 ORDER BY checked_at DESC LIMIT 1`, period.id).Scan(&outcome)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	switch outcome.String {
	case "not_covered":
		res.add(CodePayerNotCovered, payer.Name+" says this Client is not covered on "+date, l.LineID)
	case "failed":
		res.Problems = append(res.Problems, Problem{Code: CodePayerNotConfirmed, LineID: l.LineID, Overridable: true,
			Text: "Coverage on " + date + " could not be confirmed because the eligibility check did not answer"})
	default:
		res.add(CodePayerNotConfirmed, "Check this Client's eligibility to confirm "+payer.Name+" covers "+date, l.LineID)
	}
	return nil
}

func checkPrice(res *Result, l *Line, payer payerrates.Payer) {
	switch {
	case l.Region == "":
		res.add(CodeClientZIPMissing, "Add this Client's ZIP code so DoulaCloud can tell which rate region applies", l.LineID)
	case l.RateCents == nil && payer.Status == payerrates.StatusRateNotPublished:
		warning := payer.Name + " has not published its rate, so no expected amount shows"
		if !slices.Contains(res.Warnings, warning) {
			res.Warnings = append(res.Warnings, warning)
		}
	case l.RateCents == nil:
		res.add(CodeNoRate, "The rates file has no "+l.Region+" rate for "+friendlyDay(l.ServiceDate), l.LineID)
	}
}

// checkCharge blocks a Claim with no customary charge for a line, once for each
// code, and warns of a charge below the payer's rate, which caps the payment.
func checkCharge(res *Result, l *Line, payer payerrates.Payer, isAmountClosed bool) {
	if l.ChargeCents == nil {
		text := "Your Practice has no charge for " + l.ProcedureCode + ". An Owner or Admin sets it in Settings, Claim charges"
		if !slices.ContainsFunc(res.Problems, func(p Problem) bool { return p.Text == text }) {
			res.add(CodeNoCharge, text, "")
		}
		return
	}
	if isAmountClosed || l.ExpectedCents == nil || *l.ChargeCents >= *l.ExpectedCents {
		return
	}
	warning := "Your charge for " + l.ProcedureCode + " is below the " + payer.Name + " rate, so the payer may pay only your charge"
	if !slices.Contains(res.Warnings, warning) {
		res.Warnings = append(res.Warnings, warning)
	}
}

func checkLimits(ctx context.Context, tx *sql.Tx, practiceID string, v View, res *Result, l *Line, payer payerrates.Payer) error {
	for _, limit := range l.Limits {
		switch limit.Kind {
		case payerrates.KindMinimumMinutes:
			switch {
			case l.Minutes == nil:
				res.add(CodeNoDuration, "The Visit on "+friendlyDay(l.ServiceDate)+" has no duration. Record how long it lasted", l.LineID)
			case *l.Minutes < limit.Min:
				res.add(CodeUnderMinimum, fmt.Sprintf("The Visit on %s lasted %d minutes and %s pays for at least %d", friendlyDay(l.ServiceDate), *l.Minutes, payer.Name, limit.Min), l.LineID)
			}
		case payerrates.KindCount:
			var before int
			if err := tx.QueryRowContext(ctx, countBefore,
				practiceID, v.EngagementID, l.programID, l.ServiceID, l.ServiceDate, l.LineID, pregnancyWindowDays, v.ClaimID, limit.Per == payerrates.PerDay).Scan(&before); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return wrap(err)
			}
			if before+1 > limit.Max {
				res.add(CodeLimitExceeded, overLimit(payerrates.Must().ProgramOf(payer).Name, l, limit, before+1), l.LineID)
			}
		}
	}
	return nil
}

func overLimit(program string, l *Line, limit payerrates.Limit, number int) string {
	many := serviceWords[l.ServiceID]
	if limit.Max > 1 {
		many += "s"
	}
	if limit.Per == payerrates.PerDay {
		return fmt.Sprintf("%s pays for %d %s a day, and this is number %d on %s", program, limit.Max, many, number, friendlyDay(l.ServiceDate))
	}
	return fmt.Sprintf("%s pays for %d %s per pregnancy, and this is number %d across every Engagement of this Client's pregnancy", program, limit.Max, many, number)
}

// countBefore counts the live lines for the same program and service that
// come before a line (by date of service, then id), or that another Claim has
// already sent whatever their date, on every Engagement of the
// same Client at the Practice whose pregnancy is the same one: the same
// Engagement, or one whose end or due date is within 300 days of this one's.
// Only each Claim's newest version counts, so a correction is not counted
// twice. For a limit in a day it counts only the lines on this line's day.
const countBefore = `
SELECT count(*) FROM claim_lines l2
  JOIN claim_versions v2 ON v2.id = l2.version_id AND v2.version = (SELECT max(version) FROM claim_versions WHERE claim_id = v2.claim_id)
  JOIN claims c2 ON c2.id = v2.claim_id
  JOIN claim_visits cv ON cv.claim_id = c2.id AND cv.visit_id = l2.visit_id AND cv.live
  JOIN engagements e2 ON e2.id = c2.engagement_id
  JOIN engagements e1 ON e1.id = $2
 WHERE l2.practice_id = $1 AND l2.program_id = $3 AND l2.service_id = $4 AND e2.client_id = e1.client_id
   AND (e2.id = e1.id OR abs(COALESCE(e2.pregnancy_ended_on, e2.due_date) - COALESCE(e1.pregnancy_ended_on, e1.due_date)) <= $7)
   AND ((l2.service_date, l2.id) < ($5::date, $6::uuid) OR (v2.status = 'frozen' AND c2.id <> $8))
   AND (NOT $9::boolean OR l2.service_date = $5::date)`

func friendlyDay(day string) string {
	t, err := time.Parse(time.DateOnly, day)
	if err != nil {
		// coverage:ignore reason: every date here was read from a date column
		return day
	}
	return t.Format("Jan 2, 2006")
}

func daysBetween(from, to string) int {
	a, _ := time.Parse(time.DateOnly, from)
	b, _ := time.Parse(time.DateOnly, to)
	return int(b.Sub(a).Hours() / 24)
}
