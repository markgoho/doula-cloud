package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

// EligibilityStatus is how an Eligibility check came out.
type EligibilityStatus string

// The outcomes of an Eligibility check (#3467). Refused is never stored: it
// says a check was not made, because something it needs is missing.
const (
	EligibilityCovered         EligibilityStatus = "covered"
	EligibilityNotCovered      EligibilityStatus = "not_covered"
	EligibilityPlanNotEnrolled EligibilityStatus = "plan_not_enrolled"
	EligibilityFailed          EligibilityStatus = "failed"
	EligibilityRefused         EligibilityStatus = "refused"
)

const (
	reasonAgreementRequired   = "agreement_required"
	reasonNPIMissing          = "npi_missing"
	reasonNotEnrolled         = "not_enrolled"
	reasonUnsupported         = "unsupported"
	reasonNotConfigured       = "not_configured"
	reasonDetailsMissing      = "details_missing"
	reasonMismatch            = "mismatch"
	reasonTimeout             = "timeout"
	reasonUnavailable         = "unavailable"
	reasonNotAnswering        = "not_answering"
	reasonPayerRefused        = "payer_refused"
	reasonDateRefused         = "date_refused"
	reasonLaterMonth          = "later_month"
	reasonNoCheckForThatPayer = "not_a_checked_payer"
	reasonClientErased        = "client_erased"
	reasonStatementLapsed     = "statement_lapsed"
)

// EligibilityEnrollment says whether a Practice's enrollment with a payer is
// live for one transaction kind (clearinghouse.Transaction*). #3469 builds
// the enrollment record and payerenrollment.Enrollment answers from it.
type EligibilityEnrollment interface {
	Live(ctx context.Context, tx *sql.Tx, practiceID, clearinghousePayerID, transaction string) (bool, error)
}

// Eligibility runs Eligibility checks through the clearinghouse. A nil
// Eligibility refuses every check as not set up.
type Eligibility struct {
	Client     clearinghouse.Client
	Enrollment EligibilityEnrollment
}

// NewEligibility returns the checker routes and the claims builder share.
func NewEligibility(client clearinghouse.Client, enrollment EligibilityEnrollment) *Eligibility {
	return &Eligibility{Client: client, Enrollment: enrollment}
}

// Option configures Mount.
type Option func(*mountOptions)

type mountOptions struct {
	eligibility *Eligibility
}

// WithEligibility gives the Payer routes the checker they run.
func WithEligibility(e *Eligibility) Option {
	return func(o *mountOptions) { o.eligibility = e }
}

// EligibilityOutcome is what a check said, or why none was made, in plain
// words. Message names the next step.
type EligibilityOutcome struct {
	Outcome         EligibilityStatus `json:"outcome"`
	Reason          string            `json:"reason,omitempty"`
	Message         string            `json:"message"`
	PlanName        string            `json:"planName,omitempty"`
	DateOfService   string            `json:"dateOfService,omitempty"`
	CoverageFrom    string            `json:"coverageFrom,omitempty"`
	CoverageThrough string            `json:"coverageThrough,omitempty"`
	CheckedAt       string            `json:"checkedAt,omitempty"`
}

// RefusedError is a check that was not made because something it needs is
// missing. It wraps claimsagreement.ErrClaimsAgreementRequired when the
// agreement is the missing piece.
type RefusedError struct {
	Reason  string
	Message string
	cause   error
}

func (r *RefusedError) Error() string { return "engagement: eligibility check refused: " + r.Reason }

// Unwrap exposes the cause, so errors.Is sees the agreement refusal.
func (r *RefusedError) Unwrap() error { return r.cause }

func (r *RefusedError) outcome() EligibilityOutcome {
	return EligibilityOutcome{Outcome: EligibilityRefused, Reason: r.Reason, Message: r.Message}
}

// CheckResult is a finished check: what it said and the claim facts it
// leaves for #3474.
type CheckResult struct {
	CheckID string
	Outcome EligibilityOutcome
	// Name and DateOfBirth are the payer's own spelling, empty when the check
	// returned none.
	FirstName   string
	LastName    string
	DateOfBirth string
}

type asker struct {
	practiceID   string
	engagementID string
	clientID     string
	staffID      string
}

// CheckOnDate is what the claims builder (#3474) calls before each claim: it
// runs an Eligibility check on the Payer in force on date for the
// Engagement, as staffID, inside tx. A Refusal error means no check was
// made. An Engagement with no checkable Payer on date refuses with
// reason not_a_checked_payer.
func (e *Eligibility) CheckOnDate(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string, date time.Time) (CheckResult, error) {
	var clientID string
	if err := tx.QueryRowContext(ctx, `SELECT client_id FROM engagements WHERE id = $1 AND practice_id = $2`, engagementID, practiceID).Scan(&clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: read client for check: %w", err)
	}
	if err := clientstanding.ActCheckEligibility.RequireErr(ctx, tx, clientID); err != nil {
		return CheckResult{}, &RefusedError{Reason: reasonClientErased, Message: err.Error(), cause: err}
	}
	period, err := scanPayerPeriod(tx.QueryRowContext(ctx,
		`SELECT `+payerColumns+` FROM payer_periods p
		  WHERE p.engagement_id = $1 AND p.effective_from <= $2::date AND (p.effective_to IS NULL OR p.effective_to >= $2::date)`,
		engagementID, date.Format(time.DateOnly)))
	if errors.Is(err, sql.ErrNoRows) {
		return CheckResult{}, &RefusedError{Reason: reasonNoCheckForThatPayer, Message: "No Payer is recorded for that date, so there is nothing to check."}
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, err
	}
	return e.check(ctx, tx, asker{practiceID, engagementID, clientID, staffID}, period, date)
}

// requestEligibilityCheck runs the check a recorded or changed Payer asks
// for. A refusal never fails the write: the Payer is recorded and the
// outcome says why no check ran.
func (e *Eligibility) requestEligibilityCheck(ctx context.Context, c staffauth.Call, clientID string, period PayerPeriod) (PayerPeriod, error) {
	date, err := serviceDate(ctx, c.Tx, c.PracticeID, period)
	if err != nil {
		// coverage:ignore reason: RecordPayerHandler has already loaded the zone in this transaction
		return period, err
	}
	res, err := e.check(ctx, c.Tx, asker{c.PracticeID, c.EngagementID, clientID, c.StaffID}, period, date)
	var refusal *RefusedError
	switch {
	case errors.As(err, &refusal):
		if refusal.Reason != reasonLaterMonth {
			o := refusal.outcome()
			period.LastCheck = &o
		}
		return period, nil
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return period, err
	}
	return e.reload(ctx, c.Tx, period.ID, res)
}

func (e *Eligibility) reload(ctx context.Context, tx *sql.Tx, periodID string, res CheckResult) (PayerPeriod, error) {
	period, err := scanPayerPeriod(tx.QueryRowContext(ctx, `SELECT `+payerColumns+` FROM payer_periods p WHERE p.id = $1`, periodID))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PayerPeriod{}, err
	}
	period.LastCheck = &res.Outcome
	return period, nil
}

// serviceDate is the date coverage is asked for: today in the Practice's
// time zone, held inside the Payer's own dates.
func serviceDate(ctx context.Context, tx *sql.Tx, practiceID string, period PayerPeriod) (time.Time, error) {
	day, err := practiceToday(ctx, tx, practiceID)
	if err != nil {
		return time.Time{}, err
	}
	if from, err := time.Parse(time.DateOnly, period.EffectiveFrom); err == nil && day.Before(from) {
		day = from
	}
	if to, err := time.Parse(time.DateOnly, period.EffectiveTo); err == nil && day.After(to) {
		day = to
	}
	return day, nil
}

func practiceToday(ctx context.Context, tx *sql.Tx, practiceID string) (time.Time, error) {
	day, err := practicetimezone.Today(ctx, tx, practiceID)
	if err != nil {
		return time.Time{}, fmt.Errorf("engagement: practice today: %w", err)
	}
	return day.Time(), nil
}

// checkOpens is the first day a payer can be asked about date, and whether
// that day is still to come. Payers answer to the end of the current month
// (#3887): eMedNY refuses a later date, and Stedi says no payer has to
// support one.
func checkOpens(today, date time.Time) (time.Time, bool) {
	opens := date.AddDate(0, 0, 1-date.Day())
	return opens, today.Before(opens)
}

func (e *Eligibility) check(ctx context.Context, tx *sql.Tx, who asker, period PayerPeriod, date time.Time) (CheckResult, error) {
	label := payerLabel(string(period.Kind), period.Plan)
	if e == nil || e.Client == nil || e.Enrollment == nil {
		return CheckResult{}, &RefusedError{Reason: reasonNotConfigured, Message: "Eligibility checks are not set up on this server. Confirm coverage another way."}
	}
	if err := claimsagreement.RequireClaimsAgreement(ctx, tx, who.practiceID); err != nil {
		if errors.Is(err, claimsagreement.ErrClaimsAgreementRequired) {
			message := "Your Practice has not accepted the business associate agreement. Ask an Owner to accept it in Claims in Settings, then check again."
			var isOwner bool
			if err := tx.QueryRowContext(ctx,
				`SELECT 'owner' = ANY(roles) FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
				who.practiceID, who.staffID).Scan(&isOwner); err == nil && isOwner {
				message = "Your Practice has not accepted the business associate agreement. Accept it in Claims in Settings, then check again."
			}
			return CheckResult{}, &RefusedError{Reason: reasonAgreementRequired, cause: err, Message: message}
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: claims agreement: %w", err)
	}
	var npi sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT billing_npi FROM practices WHERE id = $1`, who.practiceID).Scan(&npi); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: read practice NPI: %w", err)
	}
	if strings.TrimSpace(npi.String) == "" {
		return CheckResult{}, &RefusedError{Reason: reasonNPIMissing, Message: "Your Practice's billing details have no NPI. Add it in Billing details in Settings, then check again."}
	}
	payerID, ok := eligibilityPayerID(period)
	if !ok {
		return CheckResult{}, &RefusedError{Reason: reasonUnsupported, Message: "DoulaCloud cannot check " + label + " yet. Confirm coverage another way."}
	}
	live, err := e.Enrollment.Live(ctx, tx, who.practiceID, payerID, clearinghouse.TransactionEligibility)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: eligibility enrollment: %w", err)
	}
	if !live {
		return CheckResult{}, &RefusedError{Reason: reasonNotEnrolled, Message: "Your Practice is not enrolled for eligibility checks with " + label + ". Ask for the enrollment in Claims in Settings, then check again."}
	}

	var first, last string
	var dob sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT given_name, COALESCE(family_name, ''), date_of_birth::text FROM clients WHERE id = $1`, who.clientID).Scan(&first, &last, &dob); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: read client for check: %w", err)
	}
	today, err := practiceToday(ctx, tx, who.practiceID)
	if err != nil {
		return CheckResult{}, err
	}
	if opens, waits := checkOpens(today, date); waits {
		return CheckResult{}, &RefusedError{Reason: reasonLaterMonth, Message: "This Payer can be checked from " + payerDay(opens.Format(time.DateOnly)) + "."}
	}
	stops, err := programenrollment.CheckStops(ctx, tx, who.practiceID, payerID, today.Format(time.DateOnly))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: certification statement: %w", err)
	}
	if stops != "" {
		return CheckResult{}, &RefusedError{Reason: reasonStatementLapsed, Message: stops + ", then check again."}
	}
	if err := sealedread.Record(ctx, tx, sealedread.Read{ClientID: who.clientID, EngagementID: who.engagementID, Source: sealedread.EligibilityCheck,
		Fields: []sealedread.Field{sealedread.MemberID, sealedread.Sex, sealedread.Name, sealedread.DateOfBirth}}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: %w", err)
	}
	row := checkRow{who: who, period: period, payerID: payerID, date: date.Format(time.DateOnly), at: clock.Now(ctx)}
	if last == "" || !dob.Valid {
		return e.finish(ctx, tx, row, clearinghouse.EligibilityResult{}, EligibilityFailed, reasonDetailsMissing, "", false)
	}

	// Stedi: "When checking eligibility for today, omit the service date to
	// ensure consistent behavior across payers."
	asked := clearinghouse.Date(row.date)
	if row.date == today.Format(time.DateOnly) {
		asked = ""
	}
	result, callErr := e.Client.CheckEligibility(ctx, clearinghouse.EligibilityRequest{
		PayerID: payerID, ProviderNPI: npi.String, MemberID: period.MemberID,
		Name:        clearinghouse.Person{FirstName: first, LastName: last},
		DateOfBirth: clearinghouse.Date(dob.String), DateOfService: asked,
	})
	if callErr != nil {
		return e.finish(ctx, tx, row, result, EligibilityFailed, failureReason(callErr), "", false)
	}
	outcome, reason, plan, planKnown := e.interpret(ctx, tx, who.practiceID, period, result, date)
	return e.finish(ctx, tx, row, result, outcome, reason, plan, planKnown)
}

type checkRow struct {
	who     asker
	period  PayerPeriod
	payerID string
	date    string
	at      time.Time
}

func failureReason(err error) string {
	var ce *clearinghouse.Error
	if !errors.As(err, &ce) {
		return reasonUnavailable
	}
	if ce.Kind == clearinghouse.Timeout {
		return reasonTimeout
	}
	if ce.Kind == clearinghouse.NotConfigured {
		return reasonNotConfigured
	}
	return reasonUnavailable
}

// planKinds is the Payer kind a rates-file payer of each kind makes.
var planKinds = map[payerrates.Kind]PayerKind{
	payerrates.KindManagedCare: PayerMedicaidManaged,
	payerrates.KindMedicaid:    PayerMedicaidFFS,
}

// minPlanNameMatch is the shortest name a payer may give for it to match a
// rates-file plan whose name merely contains it.
const minPlanNameMatch = 8

// dateCodes are X12's "Invalid/Missing Date(s) of Service", "Date of Service
// Not Within Allowable Inquiry Period" and "Date of Service in Future".
var dateCodes = []string{"57", "62", "63"}

// noRetryFollowups are the follow-up actions C, N and S. Beside a 42, Stedi says
// they mean the same question gets the same error until its support looks.
var noRetryFollowups = []string{"Please Correct and Resubmit", "Resubmission Not Allowed", "Do Not Resubmit; Inquiry Initiated to a Third Party"}

var mismatchCodes = []string{"58", "64", "65", "66", "67", "68", "71", "72", "73", "74", "75"}

// interpret reads a payer's answer. plan is the rates-file payer id the
// coverage belongs to and planKnown says it was found.
func (e *Eligibility) interpret(ctx context.Context, tx *sql.Tx, practiceID string, period PayerPeriod, res clearinghouse.EligibilityResult, date time.Time) (outcome EligibilityStatus, reason, plan string, planKnown bool) {
	var covering *clearinghouse.Plan
	activeElsewhere := false
	for i, p := range res.Plans {
		if !p.Active {
			continue
		}
		from, _ := time.Parse(time.DateOnly, string(p.From))
		through, _ := time.Parse(time.DateOnly, string(p.Through))
		if (p.From != "" && date.Before(from)) || (p.Through != "" && date.After(through)) {
			activeElsewhere = true
			continue
		}
		covering = &res.Plans[i]
		break
	}
	if covering == nil {
		if len(res.Rejections) > 0 && !activeElsewhere {
			return EligibilityFailed, rejectionReason(res.Rejections), "", false
		}
		return EligibilityNotCovered, "", "", false
	}
	matched, found := matchPlan(covering.Name, period)
	switch {
	case found:
		plan, planKnown = matched.ID, true
	case period.Kind == PayerMedicaidFFS:
		plan, planKnown = period.Plan, true
	default:
		return EligibilityPlanNotEnrolled, "", "", false
	}
	file := payerrates.Must()
	payer, _ := file.Payer(plan)
	if c := clearinghouseOf(file, payer); c != nil {
		live, err := e.Enrollment.Live(ctx, tx, practiceID, c.Claims, clearinghouse.TransactionClaims)
		if err == nil && !live {
			return EligibilityPlanNotEnrolled, "", plan, true
		}
	}
	return EligibilityCovered, "", plan, planKnown
}

func rejectionReason(rejections []clearinghouse.Rejection) string {
	for _, r := range rejections {
		if slices.Contains(mismatchCodes, r.Code) {
			return reasonMismatch
		}
	}
	for _, r := range rejections {
		if slices.Contains(dateCodes, r.Code) {
			return reasonDateRefused
		}
	}
	for _, r := range rejections {
		if r.Code == "42" || r.Code == "80" {
			if slices.Contains(noRetryFollowups, r.Followup) {
				return reasonNotAnswering
			}
			return reasonUnavailable
		}
	}
	for _, r := range rejections {
		if r.Code == "79" {
			return reasonNotAnswering
		}
	}
	return reasonPayerRefused
}

func normalizeName(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// matchPlan finds the rates-file plan or program a payer's plan name
// belongs to, among the period's own jurisdiction.
func matchPlan(name string, period PayerPeriod) (payerrates.Payer, bool) {
	want := normalizeName(name)
	if want == "" {
		return payerrates.Payer{}, false
	}
	for _, p := range payerrates.Must().Payers {
		if p.Jurisdiction != period.Jurisdiction || (p.Kind != payerrates.KindManagedCare && p.Kind != payerrates.KindMedicaid) {
			continue
		}
		have := normalizeName(p.Name)
		if have != "" && (strings.Contains(want, have) || (len(want) >= minPlanNameMatch && strings.Contains(have, want))) {
			return p, true
		}
	}
	return payerrates.Payer{}, false
}

// clearinghouseOf is the payer's own clearinghouse ids, or its program's,
// nil when neither has any.
func clearinghouseOf(file payerrates.File, payer payerrates.Payer) *payerrates.Clearinghouse {
	if payer.Clearinghouse != nil {
		return payer.Clearinghouse
	}
	return file.ProgramOf(payer).Clearinghouse
}

// eligibilityPayerID is the payer id the check is asked of: the plan's own,
// or its program's, or the state Medicaid program's for a Managed Care
// Payer with no plan yet.
func eligibilityPayerID(period PayerPeriod) (string, bool) {
	file := payerrates.Must()
	payer, ok := file.Payer(period.Plan)
	if !ok && period.Kind == PayerMedicaidManaged {
		payer, ok = file.Medicaid(period.Jurisdiction)
	}
	if !ok {
		return "", false
	}
	c := clearinghouseOf(file, payer)
	if c == nil {
		return "", false
	}
	return c.Eligibility, true
}

// finish stores the check, updates the Payer and writes the Activity.
func (e *Eligibility) finish(ctx context.Context, tx *sql.Tx, row checkRow, res clearinghouse.EligibilityResult, outcome EligibilityStatus, reason, plan string, planKnown bool) (CheckResult, error) {
	var planName, from, through string
	if outcome == EligibilityCovered || outcome == EligibilityPlanNotEnrolled {
		for _, p := range res.Plans {
			if p.Active {
				planName, from, through = p.Name, string(p.From), string(p.Through)
				break
			}
		}
	}
	var checkID string
	err := tx.QueryRowContext(ctx,
		`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, requested_by, checked_at, date_of_service, clearinghouse_payer_id,
		        outcome, reason, plan_name, plan, coverage_from, coverage_through, reported_first_name, reported_last_name, reported_date_of_birth, raw)
		 VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, NULLIF($9, ''), NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, '')::date, NULLIF($13, '')::date,
		        NULLIF($14, ''), NULLIF($15, ''), NULLIF($16, '')::date, $17)
		 RETURNING id`,
		row.who.practiceID, row.who.engagementID, row.period.ID, row.who.staffID, row.at, row.date, row.payerID,
		outcome, reason, planName, plan, from, through, res.Name.FirstName, res.Name.LastName, string(res.DateOfBirth), res.Raw,
	).Scan(&checkID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, fmt.Errorf("engagement: store eligibility check: %w", err)
	}

	after := row.period
	switch outcome {
	case EligibilityCovered, EligibilityPlanNotEnrolled:
		if planKnown && plan != "" && plan != after.Plan {
			after.Plan = plan
			if p, ok := payerrates.Must().Payer(plan); ok {
				if kind, ok := planKinds[p.Kind]; ok {
					after.Kind = kind
				}
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payer_periods SET confirmed_by_check_id = $1, kind = $2, plan = NULLIF($3, '') WHERE id = $4`, checkID, after.Kind, after.Plan, after.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CheckResult{}, fmt.Errorf("engagement: confirm payer: %w", err)
		}
	case EligibilityNotCovered:
		if _, err := tx.ExecContext(ctx, `UPDATE payer_periods SET confirmed_by_check_id = NULL WHERE id = $1`, after.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CheckResult{}, fmt.Errorf("engagement: unconfirm payer: %w", err)
		}
	case EligibilityFailed, EligibilityRefused:
	}

	out := EligibilityOutcome{
		Outcome: outcome, Reason: reason, PlanName: planName, DateOfService: row.date,
		CoverageFrom: from, CoverageThrough: through, CheckedAt: row.at.UTC().Format(time.RFC3339),
	}
	out.Message = eligibilityMessage(out, payerLabel(string(after.Kind), after.Plan), rejectionText(res.Rejections))

	diff := map[string]any{
		"checkId": checkID, "payerPeriodId": after.ID, "outcome": outcome, "reason": reason, "planName": planName, "plan": plan,
		"dateOfService": row.date, "coverageFrom": from, "coverageThrough": through,
		diffAfter: payerDiff(after),
	}
	if err := recordSealedFactAs(ctx, tx, row.who.practiceID, row.who.engagementID, row.who.clientID, activity.StaffActor(row.who.staffID), activity.ActionEligibilityChecked, diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CheckResult{}, err
	}
	if after.Plan != row.period.Plan || after.Kind != row.period.Kind {
		if err := recordSealedFactAs(ctx, tx, row.who.practiceID, row.who.engagementID, row.who.clientID, activity.SystemActor(), activity.ActionPayerChanged,
			map[string]any{"before": payerDiff(row.period), diffAfter: payerDiff(after), "source": "eligibility_check", "checkId": checkID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CheckResult{}, err
		}
	}
	return CheckResult{
		CheckID: checkID, Outcome: out,
		FirstName: res.Name.FirstName, LastName: res.Name.LastName, DateOfBirth: string(res.DateOfBirth),
	}, nil
}

func rejectionText(rejections []clearinghouse.Rejection) string {
	for _, r := range rejections {
		if r.Description != "" {
			return r.Description
		}
	}
	return ""
}

// eligibilityMessage is the plain-words result with its next step.
func eligibilityMessage(o EligibilityOutcome, label, payerWords string) string {
	plan := o.PlanName
	if plan == "" {
		plan = label
	}
	switch o.Outcome {
	case EligibilityCovered:
		msg := "Covered by " + plan
		if o.CoverageFrom != "" {
			msg += " from " + payerDay(o.CoverageFrom)
		}
		if o.CoverageThrough != "" {
			msg += " through " + payerDay(o.CoverageThrough)
		}
		return msg + "."
	case EligibilityNotCovered:
		return "The payer says the Client is not covered on " + payerDay(o.DateOfService) + ". The Payer stays on the record as not confirmed. You can end it from the day coverage stops."
	case EligibilityPlanNotEnrolled:
		return "Covered by " + plan + ", which your Practice is not enrolled with. The Payer is recorded. Ask for enrollment with " + plan + " in Claims in Settings, then check again."
	case EligibilityFailed, EligibilityRefused:
	}
	switch o.Reason {
	case reasonTimeout:
		return "The payer did not answer in time. Check again in a few minutes."
	case reasonMismatch:
		return "The payer could not match the name, date of birth or member ID. Compare them with the Client's card, fix the Payer or the Client's record, and check again."
	case reasonDetailsMissing:
		return "Add the Client's last name and date of birth to the Client's record, then check again."
	case reasonNotConfigured:
		return "Eligibility checks are not set up on this server. Confirm coverage another way."
	case reasonDateRefused:
		return "The payer does not answer about " + payerDay(o.DateOfService) + ". That date is outside the dates it accepts. Confirm coverage another way."
	case reasonNotAnswering:
		return "The payer does not answer checks from DoulaCloud right now, and checking again will not help. Confirm coverage another way."
	case reasonPayerRefused:
		if payerWords != "" {
			return "The payer answered: " + payerWords + ". Check the details and try again."
		}
		return "The payer refused the check. Check the details and try again."
	}
	return "The payer could not be reached. Check again in a few minutes."
}

// lastCheck reads the newest stored check of a period.
func lastCheck(ctx context.Context, tx *sql.Tx, period PayerPeriod) (EligibilityOutcome, bool, error) {
	var o EligibilityOutcome
	var reason, planName, from, through sql.NullString
	var at time.Time
	err := tx.QueryRowContext(ctx,
		`SELECT outcome, reason, plan_name, date_of_service::text, coverage_from::text, coverage_through::text, checked_at
		   FROM eligibility_checks WHERE payer_period_id = $1 ORDER BY checked_at DESC, id DESC LIMIT 1`, period.ID,
	).Scan(&o.Outcome, &reason, &planName, &o.DateOfService, &from, &through, &at)
	if errors.Is(err, sql.ErrNoRows) {
		return o, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return o, false, fmt.Errorf("engagement: read last check: %w", err)
	}
	o.Reason, o.PlanName, o.CoverageFrom, o.CoverageThrough = reason.String, planName.String, from.String, through.String
	o.CheckedAt = at.UTC().Format(time.RFC3339)
	o.Message = eligibilityMessage(o, payerLabel(string(period.Kind), period.Plan), "")
	return o, true, nil
}

// CheckPayerHandler runs an Eligibility check on demand for one Payer
// period of an Engagement (#3467). Who may: refuseFactWrite, as recording a
// Payer is. Never scheduled: it runs because a person pressed the button.
func CheckPayerHandler(e *Eligibility) apierr.Endpoint[PayerPeriod] {
	return staffauth.HandlerOf(func(w apierr.Reply[PayerPeriod], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula cannot check who pays for this work") {
			return
		}
		clientID, period, ok := lockPayerPeriod(w, r, c)
		if !ok {
			return
		}
		date, err := serviceDate(r.Context(), c.Tx, c.PracticeID, period)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		res, err := e.check(r.Context(), c.Tx, asker{c.PracticeID, c.EngagementID, clientID, c.StaffID}, period, date)
		if refusal, ok := errors.AsType[*RefusedError](err); ok {
			if claimsagreement.WriteRefusal(w, err, c.Reader.IsOwner()) {
				return
			}
			apierr.WriteError(w, refusal.Message, http.StatusConflict)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		updated, err := e.reload(r.Context(), c.Tx, period.ID, res)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, updated)
	}, staffauth.Engagement(), staffauth.PathID("payer period", "periodId"))
}
