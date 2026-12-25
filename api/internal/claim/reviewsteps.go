package claim

import (
	"context"
	"database/sql"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// ReviewStepKind is one thing that happened in a payer's review of a Claim.
type ReviewStepKind string

// What a person can record about a review.
const (
	ReviewAsked      ReviewStepKind = "asked"
	ReviewAllowed    ReviewStepKind = "allowed"
	ReviewNotAllowed ReviewStepKind = "not_allowed"
)

// ReviewChannel is how a request for a review went.
type ReviewChannel string

// Every way a request can be recorded, payerrates.ReviewChannels. The payer's
// own are Review.AskBy.
const (
	ReviewByFax   ReviewChannel = "fax"
	ReviewByEmail ReviewChannel = "email"
	ReviewByMail  ReviewChannel = "mail"
)

// The refusals recording a review gives (#4233).
const (
	MsgNoReviewToAsk         = "A review can be recorded only once the payer has denied the Claim as past its last day"
	MsgNoReviewToAnswer      = "Record that you asked for the review first"
	MsgReviewAskedNeeded     = "Enter the day you asked"
	MsgReviewSentByNeeded    = "Choose how you sent it"
	MsgReviewAskedFuture     = "The day you asked must be today or in the past"
	MsgReviewAnswerNeeded    = "Choose what the review answered"
	MsgReviewAnsweredNeeded  = "Enter the date on the letter"
	MsgReviewAnsweredFuture  = "The date on the letter must be today or in the past"
	msgReviewAskedEarly      = "The day you asked must be on or after the day the payer denied the Claim: "
	msgReviewAskedLate       = "The last day to ask was "
	msgReviewAnsweredEarly   = "The date on the letter must be on or after the day you asked: "
	fieldAskedOn             = "askedOn"
	fieldSentBy              = "sentBy"
	diffReviewStep           = "step"
	reviewAskedWithNoAnswer  = "No answer yet."
	reviewAllowedWhatsNext   = "The payer's remittance will say what it pays."
	reviewAnsweredByLetterOn = "The payer's letter is dated "
)

// ReviewStep is one step of a payer's review, as a Staff member recorded it.
type ReviewStep struct {
	Step ReviewStepKind `json:"step"`
	On   string         `json:"on"`
	// SentBy is set on a request alone.
	SentBy         ReviewChannel `json:"sentBy,omitempty"`
	RecordedByName string        `json:"recordedByName"`
	RecordedOn     string        `json:"recordedOn"`
}

// ReviewRequest is a request for a review a person made outside DoulaCloud.
type ReviewRequest struct {
	AskedOn string        `json:"askedOn"`
	SentBy  ReviewChannel `json:"sentBy"`
}

// ReviewAnswerRequest is what the payer's letter about a review said.
type ReviewAnswerRequest struct {
	Answer     ReviewStepKind `json:"answer"`
	AnsweredOn string         `json:"answeredOn"`
}

// loadReviewSteps is every step recorded for a Claim, newest first.
func loadReviewSteps(ctx context.Context, tx *sql.Tx, practiceID, claimID string) ([]ReviewStep, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, wrap(err)
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT r.step, r.happened_on::text, COALESCE(r.sent_by, ''), COALESCE(s.name, $2), r.recorded_at
		   FROM claim_review_steps r
		   LEFT JOIN staff s ON s.id = r.recorded_by AND s.deleted_at IS NULL
		  WHERE r.claim_id = $1 ORDER BY r.recorded_at DESC, r.id DESC`, claimID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var out []ReviewStep
	for rows.Next() {
		var s ReviewStep
		var recorded time.Time
		if err := rows.Scan(&s.Step, &s.On, &s.SentBy, &s.RecordedByName, &recorded); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		s.RecordedOn = string(practicetimezone.DayOf(recorded, zone))
		out = append(out, s)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return out, wrap(rows.Err())
}

// standingReview is the request that stands for a denial and its answer, each
// with no Step where there is none. A request made before the denial was for an
// earlier one, and an answer dated before the request answered an earlier one.
func standingReview(steps []ReviewStep, deniedOn string) (asked, answered ReviewStep) {
	at := slices.IndexFunc(steps, func(s ReviewStep) bool { return s.Step == ReviewAsked && s.On >= deniedOn })
	if at < 0 {
		return asked, answered
	}
	asked = steps[at]
	if at = slices.IndexFunc(steps, func(s ReviewStep) bool { return s.Step != ReviewAsked && s.On >= asked.On }); at >= 0 {
		answered = steps[at]
	}
	return asked, answered
}

// underReview is the standing of a Claim the payer has denied as past its final
// window, by how far its review has come.
func underReview(st Standing, review *Review, steps []ReviewStep, final, today string) Standing {
	review.CanRecordRequest = true
	review.asked, review.answered = standingReview(steps, review.deniedOn)
	if review.asked.Step == "" {
		if today <= review.RequestBy {
			return cannotSend(st, "Ready for the "+review.Name, "The payer's denial is here, which the review needs.", review)
		}
		return cannotSend(st, labelCannotSend, finalClosed(final), review)
	}
	review.RequestBy, review.CanRecordAnswer = "", true
	st.Action, st.Deadline, st.TriesLeft, st.Review = nil, nil, nil, review
	switch review.answered.Step {
	case ReviewNotAllowed:
		st.State, st.Label = StateCannotSend, review.Name+" not allowed"
		st.Reason = reviewAnsweredByLetterOn + prettyDate(review.answered.On) + "."
	case ReviewAllowed:
		st.State, st.Label = StateWithPayer, review.Name+" allowed"
		st.Reason = reviewAnsweredByLetterOn + prettyDate(review.answered.On) + ". " + reviewAllowedWhatsNext
	case ReviewAsked, "":
		st.State, st.Label, st.Since = StateWithPayer, review.Name+" asked for", prettyDate(review.asked.On)
		st.Reason = reviewAskedWithNoAnswer
	}
	return st
}

func (req ReviewRequest) wrong(review *Review, today string) (field, message string) {
	switch {
	case !isDay(req.AskedOn):
		return fieldAskedOn, MsgReviewAskedNeeded
	case req.AskedOn > today:
		return fieldAskedOn, MsgReviewAskedFuture
	case req.AskedOn < review.deniedOn:
		return fieldAskedOn, msgReviewAskedEarly + prettyDate(review.deniedOn)
	case req.AskedOn > review.lastDay:
		return fieldAskedOn, msgReviewAskedLate + prettyDate(review.lastDay)
	case !slices.Contains(review.AskBy, req.SentBy):
		return fieldSentBy, MsgReviewSentByNeeded
	}
	return "", ""
}

func (req ReviewAnswerRequest) wrong(review *Review, today string) (field, message string) {
	switch {
	case req.Answer != ReviewAllowed && req.Answer != ReviewNotAllowed:
		return fieldAnswer, MsgReviewAnswerNeeded
	case !isDay(req.AnsweredOn):
		return fieldAnsweredOn, MsgReviewAnsweredNeeded
	case req.AnsweredOn > today:
		return fieldAnsweredOn, MsgReviewAnsweredFuture
	case req.AnsweredOn < review.asked.On:
		return fieldAnsweredOn, msgReviewAnsweredEarly + prettyDate(review.asked.On)
	}
	return "", ""
}

// RecordReviewRequestHandler records that the Practice asked the payer to
// review a Claim it denied as past its final window: the day and how the
// request went (#4233). It sends nothing. Recording it again puts it right, or
// records another request; what was said before stays.
func RecordReviewRequestHandler() apierr.Endpoint[View] {
	return claimEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req ReviewRequest) error {
		review := view.ClaimStatus.Review
		if review == nil || !review.CanRecordRequest {
			refuse(w, MsgNoReviewToAsk)
			return errAnswered
		}
		return keepReviewStep(ctx, w, c, view, ReviewStep{Step: ReviewAsked, On: req.AskedOn, SentBy: req.SentBy}, review.asked, activity.ActionClaimReviewAsked,
			func(today string) (string, string) { return req.wrong(review, today) })
	})
}

// RecordReviewAnswerHandler records what the payer's letter said about a review
// the Practice asked for (#4233). A payment that follows still comes on a
// remittance, and it alone says what was paid.
func RecordReviewAnswerHandler() apierr.Endpoint[View] {
	return claimEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req ReviewAnswerRequest) error {
		review := view.ClaimStatus.Review
		if review == nil || !review.CanRecordAnswer {
			refuse(w, MsgNoReviewToAnswer)
			return errAnswered
		}
		return keepReviewStep(ctx, w, c, view, ReviewStep{Step: req.Answer, On: req.AnsweredOn}, review.answered, activity.ActionClaimReviewAnswered,
			func(today string) (string, string) { return req.wrong(review, today) })
	})
}

// keepReviewStep checks a step, then keeps it unless it says what already
// stands.
func keepReviewStep(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, step, standing ReviewStep, action activity.EngagementAction, wrong func(today string) (field, message string)) error {
	today, err := superbill.PracticeToday(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if field, message := wrong(today); message != "" {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
		return errAnswered
	}
	if step.Step == standing.Step && step.On == standing.On && step.SentBy == standing.SentBy {
		return nil
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO claim_review_steps (practice_id, claim_id, version_id, step, happened_on, sent_by, recorded_by, recorded_at)
		 VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7, $8)`,
		c.PracticeID, view.ClaimID, view.VersionID, step.Step, step.On, step.SentBy, c.StaffID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), action,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffReviewStep: step.Step, "on": step.On, fieldSentBy: step.SentBy})
}
