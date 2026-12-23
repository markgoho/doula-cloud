package claim

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// AnswerSource is how an answer a person typed reached the Practice.
type AnswerSource string

// The two ways an answer comes that no payer sent to DoulaCloud.
const (
	GivenByPhone AnswerSource = "phone"
	GivenOnPaper AnswerSource = "paper"
)

// What a paper remittance says beside AnswerDenied. AnswerDeniedTooLate is a
// denial as past the payer's final window, which its review needs.
const (
	AnswerPaid          PayerAnswer = "paid"
	AnswerDeniedTooLate PayerAnswer = "denied_too_late"
)

// The refusals recording an answer from a paper remittance gives (#4234).
const (
	MsgNoPaperAnswer       = "A paper answer can be recorded only on a mailed Claim whose answer the payer has not sent to DoulaCloud"
	MsgPaperAnswerNeeded   = "Choose what the remittance says"
	MsgPaperPaidNeeded     = "Enter what the payer paid, more than $0.00"
	MsgPaperReasonNeeded   = "Enter why the payer denied it"
	MsgPaperReasonLong     = "Keep why the payer denied it to 300 characters or fewer"
	MsgPaperDayNeeded      = "Enter the date on the remittance"
	MsgPaperDayFuture      = "The date on the remittance must be today or in the past"
	msgPaperDayEarly       = "The date on the remittance must be on or after the day you mailed the Claim: "
	msgPaperTooLateEarly   = "The date on the remittance must be after the last day this care could be paid for: "
	maxPaperReason         = 300
	fieldPaidCents         = "paidCents"
	diffGivenBy            = "givenBy"
	paperDenied            = "The payer denied this Claim on "
	paperDeniedTooLateTail = ", past the last day this care could be paid for."
)

// PaperQuestion is what recording an answer from a paper remittance asks. From
// is the day the Claim was first mailed. TooLate is the payer's words on paper
// for a denial its review needs, absent where it has no review.
type PaperQuestion struct {
	From    string `json:"from"`
	Again   bool   `json:"again,omitzero"`
	TooLate string `json:"tooLate,omitempty"`
}

// PaperAnswerRequest is what a paper remittance says about a mailed Claim.
// PaidCents goes with AnswerPaid and Reason with AnswerDenied.
type PaperAnswerRequest struct {
	Answer     PayerAnswer `json:"answer"`
	PaidCents  int64       `json:"paidCents,omitempty"`
	Reason     string      `json:"reason,omitempty"`
	AnsweredOn string      `json:"answeredOn"`
}

// paperStands is whether answer a came on paper and is what the Claim stands
// on: the newest one, with no remittance for its version, whenever that came,
// and no later status answer from the payer that says otherwise.
const paperStands = `(a.given_by = 'paper'
	AND NOT EXISTS (SELECT 1 FROM claim_payments q WHERE q.version_id = a.version_id)
	AND NOT EXISTS (SELECT 1 FROM claim_payer_answers b WHERE b.version_id = a.version_id AND b.given_by = a.given_by AND (b.recorded_at, b.id) > (a.recorded_at, a.id))
	AND NOT EXISTS (SELECT 1 FROM claim_status_checks o WHERE o.version_id = a.version_id AND o.checked_at > a.recorded_at AND o.category_code = ` + paperDenies + `))`

// paperDenies is the status answer that contradicts paper answer a.
const paperDenies = `CASE WHEN a.answer = 'paid' THEN '` + checkedDenied + `' ELSE '` + checkedPaid + `' END`

// paperAnswer is what a paper remittance said, kept beside what the payer sent.
type paperAnswer struct {
	answer PayerAnswer
	reason string
}

// addPaperAnswer reads the paper answer a version stands on into what came
// back for it.
func (r *returned) addPaperAnswer(ctx context.Context, tx *sql.Tx, versionID string) error {
	var said paperAnswer
	var on string
	var cents int64
	err := tx.QueryRowContext(ctx,
		`SELECT a.answer, COALESCE(a.denial_reason, ''), COALESCE(a.paid_cents, 0), a.answered_on::text FROM claim_payer_answers a WHERE a.version_id = $1 AND `+paperStands,
		versionID).Scan(&said.answer, &said.reason, &cents, &on)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	r.paper, r.paid, r.paymentCount, r.paidOn = &said, cents, 1, on
	return nil
}

func (r returned) paperReason() string {
	switch {
	case r.paper.answer == AnswerPaid:
		return "The payer paid " + dollars(r.paid) + " on " + prettyDate(r.paidOn) + "."
	case r.paper.answer == AnswerDeniedTooLate:
		return paperDenied + prettyDate(r.paidOn) + paperDeniedTooLateTail
	case r.paper.reason == "":
		return paperDenied + prettyDate(r.paidOn) + "."
	}
	return paperDenied + prettyDate(r.paidOn) + ": " + strings.TrimSuffix(r.paper.reason, ".") + "."
}

// paperQuestion is what recording a paper answer asks of a version, nil where
// the Claim was not mailed or the payer has sent its answer.
func paperQuestion(in statusInput, payer payerrates.Payer, got returned, today string) *PaperQuestion {
	mailings := in.submission.Mailings
	if len(mailings) == 0 || (got.paymentCount > 0 && got.paper == nil) {
		return nil
	}
	q := PaperQuestion{From: mailings[len(mailings)-1].Says.MailedOn, Again: got.paper != nil}
	for _, m := range mailings {
		q.From = min(q.From, m.Says.MailedOn)
	}
	if _, over := isPastFinal(payer.Filing, in.lines, today); over && payer.LateReview != nil {
		q.TooLate = payer.LateReview.PaperDenial
	}
	return &q
}

func (req PaperAnswerRequest) wrong(q PaperQuestion, final, today string) (field, message string) {
	switch {
	case !isDay(req.AnsweredOn):
		return fieldAnsweredOn, MsgPaperDayNeeded
	case req.AnsweredOn > today:
		return fieldAnsweredOn, MsgPaperDayFuture
	case req.AnsweredOn < q.From:
		return fieldAnsweredOn, msgPaperDayEarly + prettyDate(q.From)
	case req.Answer == AnswerPaid && req.PaidCents <= 0:
		return fieldPaidCents, MsgPaperPaidNeeded
	case req.Answer == AnswerDenied && req.Reason == "":
		return diffReason, MsgPaperReasonNeeded
	case req.Answer == AnswerDenied && utf8.RuneCountInString(req.Reason) > maxPaperReason:
		return diffReason, MsgPaperReasonLong
	case req.Answer == AnswerPaid, req.Answer == AnswerDenied:
		return "", ""
	case req.Answer != AnswerDeniedTooLate || q.TooLate == "":
		return fieldAnswer, MsgPaperAnswerNeeded
	case req.AnsweredOn <= final:
		return fieldAnsweredOn, msgPaperTooLateEarly + prettyDate(final)
	}
	return "", ""
}

// RecordPaperAnswerHandler records what a paper remittance says about a Claim
// the Practice mailed, which may never reach DoulaCloud (#4234). The Claim
// stands on it until the payer sends an answer. Recording it again puts it
// right; what was said before stays. It sends nothing.
func RecordPaperAnswerHandler() apierr.Endpoint[View] {
	return claimEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req PaperAnswerRequest) error {
		q := view.ClaimStatus.PaperAnswer
		if q == nil {
			refuse(w, MsgNoPaperAnswer)
			return errAnswered
		}
		today, err := superbill.PracticeToday(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
		payer, _ := payerrates.Must().Payer(payerOf(view.Lines))
		final, _ := isPastFinal(payer.Filing, view.Lines, today)
		req.Reason = strings.TrimSpace(req.Reason)
		if field, message := req.wrong(*q, final, today); message != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
			return errAnswered
		}
		if req.Answer != AnswerPaid {
			req.PaidCents = 0
		}
		if req.Answer != AnswerDenied {
			req.Reason = ""
		}
		if _, err := c.Tx.ExecContext(ctx,
			`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, given_by, answer, paid_cents, denial_reason, answered_on, recorded_by, recorded_at)
			 VALUES ($1, $2, $3, $4, $5, NULLIF($6::bigint, 0), NULLIF($7, ''), $8, $9, $10)`,
			c.PracticeID, view.ClaimID, view.VersionID, GivenOnPaper, req.Answer, req.PaidCents, req.Reason, req.AnsweredOn, c.StaffID, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
		return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimPaperAnswerRecorded,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffGivenBy: GivenOnPaper, fieldAnswer: req.Answer,
				fieldPaidCents: req.PaidCents, diffReason: req.Reason, fieldAnsweredOn: req.AnsweredOn})
	})
}
