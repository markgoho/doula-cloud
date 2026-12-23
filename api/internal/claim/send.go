package claim

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// Refusals the send gives beyond the Problems a Check names.
const (
	MsgCannotSend         = "This Claim cannot be sent yet. Fix what is listed under Before you send"
	MsgCheckDidNotAnswer  = "The eligibility check did not answer. Check again, or say you confirmed this Client's coverage another way"
	msgOverrideDatesLabel = "dates"
	diffVersionID         = "versionId"
)

// SendRequest is what the sender states. CoverageConfirmedElsewhere is the
// Staff member saying she confirmed this Client's coverage another way; it
// lets through only a check that did not answer. PaymentTrackedElsewhere is
// her saying the payment will be followed outside DoulaCloud; it lets through
// only a remittance enrollment that is not live. DelayReason is the payer's
// code for why a Claim past its filing window is late, with the date that
// delay ended where the reason counts from one (#3864). ReviewCause is which
// cause the payer's review considers applies to a Claim past its final window,
// and DelayEndedOn is then that cause's date (#4041).
type SendRequest struct {
	CoverageConfirmedElsewhere bool   `json:"coverageConfirmedElsewhere"`
	PaymentTrackedElsewhere    bool   `json:"paymentTrackedElsewhere"`
	DelayReason                string `json:"delayReason,omitempty"`
	DelayEndedOn               string `json:"delayEndedOn,omitempty"`
	ReviewCause                string `json:"reviewCause,omitempty"`
}

// SendHandler checks eligibility for each date of service, freezes the draft
// version and queues it for the clearinghouse, all in the request's
// transaction. A second press, or a retry of the same press, finds the
// version frozen and changes nothing.
func SendHandler(elig *engagement.Eligibility) apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		var req SendRequest
		if !apierr.DecodeJSONOptional(w, r, &req) {
			// coverage:ignore reason: DecodeJSONOptional has written the refusal; its own tests cover every bad body
			return
		}
		if !lockClaim(ctx, w, c) {
			// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok || !agreementHolds(ctx, w, c) {
			return
		}
		if view.Status == StatusFrozen {
			sendAgain(ctx, w, r, c, view, req)
			return
		}
		if view.FrequencyCode == FrequencyVoid {
			if !statementHolds(ctx, w, c, view, false) {
				return
			}
			sendWithdrawal(ctx, w, r, c, view)
			return
		}
		sendDraft(ctx, w, r, c, elig, view, req)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}

func loadForSend(ctx context.Context, w http.ResponseWriter, c staffauth.Call) (View, bool) {
	view, err := loadView(ctx, c.Tx, c.PracticeID, c.ID("claimId"))
	if err != nil || view.EngagementID != c.EngagementID {
		if err == nil || errors.Is(err, errNoClaim) {
			apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
			return view, false
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return view, false
	}
	if len(view.Lines) == 0 {
		refuse(w, MsgNoLines)
		return view, false
	}
	if view.ClaimStatus.reach.closed {
		refuse(w, MsgClientErased)
		return view, false
	}
	if !c.Reader.IsOwnerOrAdmin() {
		for _, l := range view.Lines {
			if l.RenderingStaffID != c.StaffID {
				apierr.WriteError(w, MsgOwnVisitsOnly, http.StatusForbidden)
				return view, false
			}
		}
	}
	return view, true
}

// sendAgain answers a press on a version already frozen. One whose send never
// got through is queued again, with the same patient control number and
// Idempotency-Key; any other is waiting, sent or refused, and the press
// changes nothing. A Claim that is late by now is asked why again.
func sendAgain(ctx context.Context, w apierr.Reply[View], r *http.Request, c staffauth.Call, view View, req SendRequest) {
	if view.Submission != nil && view.Submission.CanSendAgain {
		if view.ClaimStatus.State == StateCannotSend {
			refuse(w, view.ClaimStatus.Reason)
			return
		}
		if view.FrequencyCode != FrequencyVoid && slices.ContainsFunc(view.Lines, func(l Line) bool { return l.PaidOnClaimID != nil }) {
			refuse(w, MsgVisitStillPaid)
			return
		}
		if !statementHolds(ctx, w, c, view, view.FrequencyCode != FrequencyVoid) || !visitsOver(ctx, w, c, view) {
			return
		}
		late, ok := delayGiven(ctx, w, c, view, req)
		if !ok {
			return
		}
		if err := queueSubmission(ctx, c, view, nil, late); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
	}
	writeView(w, r, c)
}

// visitsOver refuses to send again a Claim with a Visit that was moved after
// the version was frozen and is not over now. A withdrawal bills no care.
func visitsOver(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View) bool {
	if view.FrequencyCode == FrequencyVoid {
		return true
	}
	visits, err := loadVisitRows(ctx, c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	for _, l := range view.Lines {
		if isNotOver(ctx, visits, l.VisitID) {
			refuse(w, MsgVisitNotYet)
			return false
		}
	}
	return true
}

func sendDraft(ctx context.Context, w apierr.Reply[View], r *http.Request, c staffauth.Call, elig *engagement.Eligibility, view View, req SendRequest) {
	if view.ClaimStatus.State == StateCannotSend {
		refuse(w, view.ClaimStatus.Reason)
		return
	}
	for _, p := range view.Problems {
		if p.Code != CodePayerNotConfirmed && !letsRemittance(p, req) {
			refuse(w, MsgCannotSend+": "+p.Text)
			return
		}
	}
	late, ok := delayGiven(ctx, w, c, view, req)
	if !ok {
		return
	}
	unanswered, ok := coverageUnanswered(ctx, w, c, elig, view)
	if !ok {
		return
	}
	view, err := loadView(ctx, c.Tx, c.PracticeID, c.ID("claimId"))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	for _, p := range view.Problems {
		if (p.Code != CodePayerNotConfirmed || !p.Overridable) && !letsRemittance(p, req) {
			// coverage:ignore reason: a check can bring up a Problem the first pass could not see (a plan the Practice has no enrollment for); the fixtures' one-payer file cannot reach it
			refuse(w, MsgCannotSend+": "+p.Text)
			return
		}
	}
	overridden := unanswered
	if len(overridden) > 0 && !req.CoverageConfirmedElsewhere {
		refuse(w, MsgCheckDidNotAnswer)
		return
	}
	if err := freeze(ctx, c, view); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if slices.ContainsFunc(view.Problems, func(p Problem) bool { return p.Code == CodeRemittanceNotLive }) {
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionRemittanceOverride,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffPayerID: view.Lines[0].PayerID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
	}
	var override *overrideRecord
	if len(overridden) > 0 {
		slices.Sort(overridden)
		override = &overrideRecord{dates: overridden}
	}
	if err := queueSubmission(ctx, c, view, override, late); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	writeView(w, r, c)
}

// coverageUnanswered checks eligibility for each date of service and is the
// dates no answer came for. It writes the refusal itself.
func coverageUnanswered(ctx context.Context, w http.ResponseWriter, c staffauth.Call, elig *engagement.Eligibility, view View) ([]string, bool) {
	if view.ClaimStatus.reach.held {
		return unconfirmedDates(view), true
	}
	var unanswered []string
	for _, date := range serviceDates(view.Lines) {
		day, _ := time.Parse(time.DateOnly, date)
		res, err := elig.CheckOnDate(ctx, c.Tx, c.PracticeID, c.EngagementID, c.StaffID, day)
		var refused *engagement.RefusedError
		switch {
		case errors.As(err, &refused):
			refuse(w, MsgCannotSend+": "+refused.Message)
			return nil, false
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return nil, false
		case res.Outcome.Outcome == engagement.EligibilityNotCovered:
			refuse(w, MsgCannotSend+": "+res.Outcome.Message)
			return nil, false
		case res.Outcome.Outcome == engagement.EligibilityFailed:
			unanswered = append(unanswered, date)
		}
	}
	return unanswered, true
}

// delayGiven is the reason a late Claim goes with, nil for one in time. It
// writes the refusal itself.
func delayGiven(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, req SendRequest) (*delay, bool) {
	today, err := superbill.PracticeToday(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return nil, false
	}
	given, field, message := view.Late.answer(req, today)
	if message != "" {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
		return nil, false
	}
	return given, true
}

func letsRemittance(p Problem, req SendRequest) bool {
	return p.Code == CodeRemittanceNotLive && req.PaymentTrackedElsewhere
}

type overrideRecord struct{ dates []string }

func serviceDates(lines []Line) []string {
	var dates []string
	for _, l := range lines {
		if !slices.Contains(dates, l.ServiceDate) {
			dates = append(dates, l.ServiceDate)
		}
	}
	slices.Sort(dates)
	return dates
}

// freeze copies what a draft reads live (the Visit's Doula and minutes, that
// Doula's name and NPI, the Practice's charge, and the Payer period, region and
// rate) onto each line as it was checked, then freezes the version with who and when.
func freeze(ctx context.Context, c staffauth.Call, view View) error {
	if len(view.Lines) == 0 {
		// coverage:ignore reason: loadForSend refused a Claim with no lines earlier in this transaction
		return errNoLines
	}
	if view.FrequencyCode != FrequencyVoid {
		for _, l := range view.Lines {
			if _, err := c.Tx.ExecContext(ctx,
				`UPDATE claim_lines SET charge_cents = $2, payer_period_id = $3, region = $4, region_place = $5, rate_cents = $6,
				        expected_cents = $7, rate_effective_from = $8, minutes = $9, rendering_staff_id = $10, rendering_npi = $11, rendering_name = $12
				  WHERE id = $1`,
				l.LineID, l.ChargeCents, l.periodID, l.Region, l.RegionPlace, l.RateCents, l.ExpectedCents, l.RateEffectiveFrom,
				l.Minutes, l.RenderingStaffID, l.RenderingNPI, l.filingName); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return wrap(err)
			}
		}
	}
	basis, source := recommendationRelied(view.Lines[0].PayerID, serviceDates(view.Lines))
	_, err := c.Tx.ExecContext(ctx,
		`UPDATE claim_versions SET status = 'frozen', frozen_at = $1, frozen_by = $2, recommendation_basis = $4, recommendation_source = $5
		  WHERE id = $3 AND status = 'draft'`,
		clock.Now(ctx), c.StaffID, view.VersionID, basis, source)
	return wrap(err)
}

// recommendationRelied is the recommendation the Claim rests on, recorded on
// the version when it freezes: the payer's statewide standing orders where one
// covers every date of service, nothing where a date has none.
func recommendationRelied(payerID string, dates []string) (basis, source *string) {
	payer, _ := payerrates.Must().Payer(payerID)
	var pages []string
	for _, date := range dates {
		order, ok := payer.StandingOrderOn(date)
		if !ok {
			return nil, nil
		}
		if !slices.Contains(pages, order.Source) {
			pages = append(pages, order.Source)
		}
	}
	basisValue, named := "standing_order", strings.Join(pages, ", ")
	return &basisValue, &named
}

func queueSubmission(ctx context.Context, c staffauth.Call, view View, override *overrideRecord, late *delay) error {
	now := clock.Now(ctx)
	var by *string
	var at *time.Time
	var dates []string
	if override != nil {
		by, at, dates = &c.StaffID, &now, override.dates
	}
	var reason, endedOn, cause *string
	if late != nil {
		reason, endedOn = &late.code, &late.endedOn
		if late.cause != "" {
			cause = &late.cause
		}
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO claim_submissions (practice_id, claim_id, version_id, requested_by, created_at, override_by, override_at, override_dates,
		                                delay_reason, delay_ended_on, review_cause)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date[], $9, $10, $11)`,
		c.PracticeID, view.ClaimID, view.VersionID, c.StaffID, now, by, at, pgDates(dates), reason, endedOn, cause); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	actor := activity.StaffActor(c.StaffID)
	if override != nil {
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, actor, activity.ActionEligibilityOverride,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, msgOverrideDatesLabel: override.dates}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	if late != nil {
		if err := recordCause(ctx, c, view, *late); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, actor, activity.ActionDelayReasonGiven,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, fieldDelayReason: late.code, fieldDelayEndedOn: late.endedOn}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, actor, activity.ActionClaimSubmitted,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffVersion: view.Version, diffLineCount: len(view.Lines), diffFrequency: view.FrequencyCode, diffHeldValues: view.ClaimStatus.reach.held})
}

// recordCause records who stated the cause a Claim past its final window goes
// with, and its date. Any other Claim has none.
func recordCause(ctx context.Context, c staffauth.Call, view View, given delay) error {
	if given.cause == "" {
		return nil
	}
	return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionReviewCauseStated,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, fieldReviewCause: given.cause, fieldDelayEndedOn: given.endedOn})
}

// pgDates writes a date list as a Postgres array literal, or null for none.
func pgDates(dates []string) any {
	if dates == nil {
		return nil
	}
	return "{" + strings.Join(dates, ",") + "}"
}

// lockedView is the Claim a write is about to change, locked against another.
func lockedView(ctx context.Context, w http.ResponseWriter, c staffauth.Call) (View, bool) {
	if refuseRole(w, c.Reader) || !lockClaim(ctx, w, c) {
		return View{}, false
	}
	return loadForSend(ctx, w, c)
}

func lockClaim(ctx context.Context, w http.ResponseWriter, c staffauth.Call) bool {
	if _, err := c.Tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "claim-send:"+c.ID("claimId")); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	return true
}

func agreementHolds(ctx context.Context, w http.ResponseWriter, c staffauth.Call) bool {
	err := claimsagreement.RequireClaimsAgreement(ctx, c.Tx, c.PracticeID)
	if err == nil {
		return true
	}
	if !claimsagreement.WriteRefusal(w, err, c.Reader.IsOwner()) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
	}
	return false
}
