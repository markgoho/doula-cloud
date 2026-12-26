package claim

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/superbill"
)

// The refusals a send past the payer's filing window gives.
const (
	MsgDelayReasonNeeded = "Choose why this Claim is late"
	MsgDelayReasonUnfit  = "This reason does not fit this Claim. Choose another"
	MsgDelayDateNeeded   = "Enter the date the delay ended"
	MsgDelayDateFuture   = "The date the delay ended must be today or in the past"
	MsgDelayOnPaper      = "This reason goes on paper. Mail the Claim, then record it"
	MsgReviewCauseNeeded = "Choose what caused the delay"
	fieldDelayReason     = "delayReason"
	fieldDelayEndedOn    = "delayEndedOn"
	fieldReviewCause     = "reviewCause"
)

var (
	errWindowClosed = errors.New("claim: the payer's time for this Claim has ended")
	errLate         = errors.New("claim: the Claim is past the filing window and carries no delay reason that still holds")
)

// Late is what a Claim past its payer's filing window needs before it can be
// sent (#3864). The sender picks the reason: none is ever chosen for her.
type Late struct {
	WindowDays int    `json:"windowDays"`
	EndedOn    string `json:"endedOn"`
	// RecordsYears is how long the payer wants the proof of the delay kept.
	RecordsYears int          `json:"recordsYears"`
	Reasons      []LateReason `json:"reasons"`
	// Paper is what a Claim mailed with one of the paper reasons needs, absent
	// where none is offered.
	Paper *LatePaper `json:"paper,omitzero"`
	// ForReview is set on a Claim past the final window too, which goes only to
	// get the denial the payer's review needs (#4041).
	ForReview *LateForReview `json:"forReview,omitzero"`
}

// LateForReview is what the sender states about a Claim sent to be denied: one
// of Causes and its date, Days or fewer ago. That date is then the only one
// asked for, whatever the delay reason.
type LateForReview struct {
	Review string                 `json:"review"`
	Days   int                    `json:"days"`
	Causes []payerrates.LateCause `json:"causes"`
	route  *payerrates.LateReview
}

// LateReason is a delay reason the Claim may be sent with. AnsweredOn is the
// day the payer denied or returned it, where the reason counts from that; a
// reason without one asks for the date its DateLabel names.
type LateReason struct {
	Code       string `json:"code"`
	Label      string `json:"label"`
	Show       string `json:"show"`
	Days       int    `json:"days"`
	DateLabel  string `json:"dateLabel,omitempty"`
	AnsweredOn string `json:"answeredOn,omitempty"`
	// OnPaper is true where the Practice mails the Claim itself (#4040). Attach
	// says Show goes with it, and NumberLabel and Number are the payer's claim
	// number its form asks for, Number empty where no Claim here holds one.
	OnPaper     bool   `json:"onPaper,omitzero"`
	Attach      bool   `json:"attach,omitzero"`
	NumberLabel string `json:"numberLabel,omitempty"`
	Number      string `json:"number,omitempty"`
	reason      payerrates.DelayReason
}

// Review is where a person asks for a Claim past the payer's final window to
// be paid (#3866). RequestBy is set once the payer's denial for that is here.
type Review struct {
	Name      string   `json:"name"`
	For       string   `json:"for"`
	Needs     string   `json:"needs"`
	Days      int      `json:"days"`
	RequestBy string   `json:"requestBy,omitempty"`
	SendTo    []string `json:"sendTo"`
	// AskBy is the ways the payer takes the request.
	AskBy []ReviewChannel `json:"askBy"`
	// Form is what the payer wants sent with the request, and FormURL where it
	// is.
	Form    string `json:"form"`
	FormURL string `json:"formUrl"`
	// CanRecordRequest and CanRecordAnswer are what a person may record about
	// the review now (#4233).
	CanRecordRequest bool `json:"canRecordRequest,omitzero"`
	CanRecordAnswer  bool `json:"canRecordAnswer,omitzero"`

	deniedOn, lastDay string
	asked, answered   ReviewStep
}

// delay is why a late Claim goes and the day that delay ended. cause is set on
// one sent for the payer's review, and endedOn is then the cause's date.
type delay struct{ code, endedOn, cause string }

// sendWindow is what the payer's deadlines say about sending a version: the
// date to show, and why it can no longer go, empty while it can. forReview is
// set on one that can go only to be denied, and noReview on one the payer's
// review does not take.
// lastDay is the last day it could go in time, set once that has passed.
type sendWindow struct {
	deadline            *StatusDeadline
	closed, lastDay     string
	forReview, noReview bool
}

func isPastFinal(filing *payerrates.Filing, lines []Line, today string) (string, bool) {
	final, ok := filing.FinalBy(earliestService(lines))
	return final, ok && today > final
}

func finalClosed(final string) string {
	return "The last day this care could be paid for was " + prettyDate(final) + "."
}

func correctionClosed(by string) string {
	return "The time to correct this Claim ended on " + prettyDate(by) + "."
}

// contractNote says a plan's published day is not the contract's own, and that
// a day has passed. It is empty for a payer whose days no contract changes.
func contractNote(payer payerrates.Payer, by, today string) string {
	isLate := by < today
	switch contract := payer.Filing.Contract; {
	case contract == payerrates.ContractWithin && isLate:
		return "Past " + payer.Name + "'s longest time."
	case contract == payerrates.ContractWithin:
		return payer.Name + "'s longest time. Your contract can be shorter."
	case contract == payerrates.ContractFirst && isLate:
		return "Late by " + payer.Name + "'s published rule. Your contract can differ."
	case contract == payerrates.ContractFirst:
		return payer.Name + "'s published rule. Your contract can differ."
	}
	return ""
}

func correctionDeadline(payer payerrates.Payer, by, today string) *StatusDeadline {
	d := &StatusDeadline{Label: labelCorrectBy, Date: by, Note: contractNote(payer, by, today)}
	if by < today {
		d.Label = labelCorrectionEnded
	}
	return d
}

// windowOf reads the payer's deadlines for a version nobody has decided yet. A
// withdrawal has none. A correction of a paid Claim is bound by the days from
// the payer's answer, and any other sending by the final window too, past which
// it goes only for the payer's review.
func windowOf(ctx context.Context, tx *sql.Tx, in statusInput, payer payerrates.Payer, today string) (sendWindow, error) {
	var w sendWindow
	filing := payer.Filing
	if in.frequency == FrequencyVoid {
		return w, nil
	}
	final, over := isPastFinal(filing, in.lines, today)
	if over && in.frequency != FrequencyCorrection {
		w.lastDay = final
		isTaken, err := reviewTakes(ctx, tx, payer, in)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return w, err
		}
		if !isTaken {
			w.closed, w.noReview = finalClosed(final), true
			return w, nil
		}
		w.forReview = true
	}
	if in.follows {
		answered, err := correctedAnswer(ctx, tx, in.practiceID, in.versionID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return w, err
		}
		if by, ok := filing.CorrectBy(answered, earliestService(in.lines)); ok {
			if in.frequency != FrequencyCorrection && final != "" && !over {
				by = min(by, final)
			}
			w.deadline = correctionDeadline(payer, by, today)
			if by < today && filing.Binding() != nil {
				w.closed, w.lastDay = correctionClosed(by), by
				if over && in.frequency != FrequencyCorrection {
					w.lastDay = min(by, final)
				}
			}
		}
		return w, nil
	}
	if w.forReview {
		return w, nil
	}
	if timely, ok := filing.TimelyBy(earliestService(in.lines)); ok {
		w.deadline = &StatusDeadline{Label: "Send by", Date: timely, Note: contractNote(payer, timely, today)}
		if today > timely {
			w.deadline.Label = fmt.Sprintf("%d days ended", filing.TimelyDays)
		}
	}
	return w, nil
}

const withdrawnBefore = `
SELECT EXISTS (
  SELECT 1 FROM claim_versions w
    JOIN claim_lines wl ON wl.version_id = w.id
    JOIN claim_lines l ON l.visit_id = wl.visit_id
   WHERE l.version_id = $1 AND w.claim_id <> $2 AND w.frequency_code = '` + FrequencyVoid + `' AND w.status = 'frozen')`

// reviewTakes is whether the payer's review considers a Claim past the final
// window. It takes no care billed again after its Claim was withdrawn.
func reviewTakes(ctx context.Context, tx *sql.Tx, payer payerrates.Payer, in statusInput) (bool, error) {
	if payer.LateReview == nil {
		return false, nil
	}
	var wasWithdrawn bool
	err := tx.QueryRowContext(ctx, withdrawnBefore, in.versionID, in.claimID).Scan(&wasWithdrawn)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return !wasWithdrawn, wrap(err)
}

// correctedAnswer is the day the payer answered the version this one follows.
func correctedAnswer(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (string, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return "", wrap(err)
	}
	var on string
	err = tx.QueryRowContext(ctx,
		`SELECT answer.day::text FROM claim_versions v JOIN LATERAL (
		   SELECT `+claimmoney.PaymentDay+` AS day, p.received_at AS at, p.id FROM claim_payments p WHERE p.version_id = v.corrects_version_id
		   UNION ALL
		   SELECT a.answered_on, a.recorded_at, a.id FROM claim_payer_answers a WHERE a.version_id = v.corrects_version_id AND `+claimmoney.PaperStands+`) answer ON true
		  WHERE v.id = $1 ORDER BY answer.at DESC, answer.id DESC LIMIT 1`, versionID, zone.String()).Scan(&on)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return on, wrap(err)
}

// returnedOn is the day the payer last returned an earlier version of a Claim
// before deciding it, empty when it never has.
func returnedOn(ctx context.Context, tx *sql.Tx, practiceID, claimID, versionID string) (string, error) {
	var at time.Time
	err := tx.QueryRowContext(ctx,
		`SELECT received_at FROM claim_acknowledgments WHERE claim_id = $1 AND version_id <> $2 AND NOT accepted ORDER BY received_at DESC LIMIT 1`, claimID, versionID).Scan(&at)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	day, err := practicetimezone.On(ctx, tx, practiceID, at)
	return string(day), wrap(err)
}

const deniedAsLate = `
SELECT EXISTS (
  SELECT 1 FROM claim_payments p JOIN claim_versions v ON v.id = p.version_id
   WHERE v.claim_id = $1
     AND (p.adjustments @> jsonb_build_array(jsonb_build_object('code', $2::text))
          OR EXISTS (SELECT 1 FROM claim_payment_lines pl
                      WHERE pl.payment_id = p.id AND pl.adjustments @> jsonb_build_array(jsonb_build_object('code', $2::text)))))
    OR EXISTS (SELECT 1 FROM claim_payer_answers a WHERE a.claim_id = $1 AND a.answer = 'denied_too_late' AND ` + claimmoney.PaperStands + `)`

const sentBefore = `
SELECT EXISTS (
  SELECT 1 FROM claims c
    JOIN claim_versions v ON v.claim_id = c.id
    JOIN engagements e ON e.id = c.engagement_id
    JOIN claim_lines l ON l.version_id = v.id
   WHERE c.practice_id = $1 AND ` + reachedPayer + ` AND l.payer_id = $2
     AND e.client_id = (SELECT e2.client_id FROM claims c2 JOIN engagements e2 ON e2.id = c2.engagement_id WHERE c2.id = $3))`

// loadLate is the question a Claim past its filing window asks, nil when it is
// in time, is a withdrawal, or goes to a payer whose window is not on file or is
// its contract's to set. A
// reason the Claim's own facts rule out is not in it.
func loadLate(ctx context.Context, tx *sql.Tx, payer payerrates.Payer, in statusInput, today string) (*Late, error) {
	timely, ok := payer.Filing.Binding().TimelyBy(earliestService(in.lines))
	if !ok || today <= timely || in.frequency == FrequencyVoid {
		return nil, nil //nolint:nilnil // nil is the answer "not late", which a caller reads as such
	}
	late := &Late{WindowDays: payer.Filing.TimelyDays, EndedOn: timely, Reasons: []LateReason{}}
	rules := payer.LateClaims
	if rules == nil {
		return late, nil
	}
	late.RecordsYears = rules.RecordsYears

	use, answered := payerrates.LateFirst, ""
	var err error
	switch {
	case in.frequency == FrequencyCorrection:
		use = payerrates.LateCorrection
	case in.follows:
		use = payerrates.LateResent
		answered, err = correctedAnswer(ctx, tx, in.practiceID, in.versionID)
	default:
		if answered, err = returnedOn(ctx, tx, in.practiceID, in.claimID, in.versionID); answered != "" {
			use = payerrates.LateResent
		}
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	var wasLate, isKnown bool
	if err := tx.QueryRowContext(ctx, deniedAsLate, in.claimID, rules.TimelinessCode).Scan(&wasLate); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	if err := tx.QueryRowContext(ctx, sentBefore, in.practiceID, payer.ID, in.claimID).Scan(&isKnown); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	if _, over := isPastFinal(payer.Filing, in.lines, today); over && use != payerrates.LateCorrection {
		route := payer.LateReview
		late.ForReview = &LateForReview{Review: route.Name, Days: route.SendDays, Causes: route.Causes, route: route}
	}
	for _, r := range rules.Reasons {
		isWithdrawnBarred := late.ForReview != nil && r.NumberLabel != ""
		if !slices.Contains(r.Fits, use) || (r.FirstClaimOnly && isKnown) || isWithdrawnBarred {
			continue
		}
		offered := LateReason{Code: r.Code, Label: r.Label, Show: r.Show, Days: r.Days, DateLabel: r.DateLabel,
			OnPaper: r.Send == payerrates.LatePaper, Attach: r.Attach, NumberLabel: r.NumberLabel, reason: r}
		if r.FromAnswer {
			by, ok := r.EndsOn(answered)
			if !ok || today > by || wasLate {
				continue
			}
			offered.AnsweredOn = answered
		}
		if late.ForReview != nil {
			offered.Days, offered.DateLabel, offered.AnsweredOn = late.ForReview.Days, "", ""
		}
		late.Reasons = append(late.Reasons, offered)
	}
	return late, late.addPaper(ctx, tx, *rules, in)
}

// chosen is the reason offered under a code, and what is wrong with the code.
func (l *Late) chosen(code string) (LateReason, string) {
	if code == "" {
		return LateReason{}, MsgDelayReasonNeeded
	}
	at := slices.IndexFunc(l.Reasons, func(r LateReason) bool { return r.Code == code })
	if at < 0 {
		return LateReason{}, MsgDelayReasonUnfit
	}
	return l.Reasons[at], ""
}

// answer checks what the sender gave against what the Claim may be sent with.
// It returns the field at fault and the message, both empty when it holds.
func (l *Late) answer(req SendRequest, today string) (given *delay, field, message string) {
	if l == nil {
		return nil, "", ""
	}
	chosen, wrong := l.chosen(req.DelayReason)
	if wrong == "" && chosen.OnPaper {
		wrong = MsgDelayOnPaper
	}
	if wrong != "" {
		return nil, fieldDelayReason, wrong
	}
	return l.holds(chosen, delay{endedOn: req.DelayEndedOn, cause: req.ReviewCause}, today, today)
}

// holds checks the dates a Claim goes on, counted to the day it goes: the
// reason's own, or the cause's on one that goes for the payer's review.
func (l *Late) holds(chosen LateReason, stated delay, goes, today string) (given *delay, field, message string) {
	if l.ForReview == nil {
		return chosen.holds(stated.endedOn, goes, today)
	}
	if _, ok := l.ForReview.route.Cause(stated.cause); !ok {
		return nil, fieldReviewCause, MsgReviewCauseNeeded
	}
	by, ok := l.ForReview.route.SendBy(stated.endedOn)
	switch {
	case !ok:
		return nil, fieldDelayEndedOn, MsgDelayDateNeeded
	case stated.endedOn > today:
		return nil, fieldDelayEndedOn, MsgDelayDateFuture
	case goes > by:
		return nil, fieldDelayEndedOn, fmt.Sprintf("A Claim can go for %d days after this date. They ended on %s", l.ForReview.Days, prettyDate(by))
	}
	stated.code = chosen.Code
	return &stated, "", ""
}

// holds checks the date a delay ended against the reason's days, counted to the
// day the Claim goes.
func (r LateReason) holds(ended, goes, today string) (given *delay, field, message string) {
	if r.AnsweredOn != "" {
		ended = r.AnsweredOn
	}
	by, ok := r.reason.EndsOn(ended)
	switch {
	case !ok:
		return nil, fieldDelayEndedOn, MsgDelayDateNeeded
	case ended > today:
		return nil, fieldDelayEndedOn, MsgDelayDateFuture
	case goes > by:
		return nil, fieldDelayEndedOn, fmt.Sprintf("This reason lasts %d days. It ended on %s", r.Days, prettyDate(by))
	}
	return &delay{code: r.Code, endedOn: ended}, "", ""
}

// filingHold is why a queued version may no longer be filed: the days run on
// while a send waits, and a claim counts as sent on the day the payer gets it.
func filingHold(ctx context.Context, tx *sql.Tx, in statusInput, given delay) error {
	today, err := superbill.PracticeToday(ctx, tx, in.practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := tx.QueryRowContext(ctx, `SELECT frequency_code, corrects_version_id IS NOT NULL FROM claim_versions WHERE id = $1`, in.versionID).
		Scan(&in.frequency, &in.follows); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	payer, _ := payerrates.Must().Payer(in.lines[0].PayerID)
	window, err := windowOf(ctx, tx, in, payer, today)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if window.closed != "" {
		return errWindowClosed
	}
	timely, ok := payer.Filing.Binding().TimelyBy(earliestService(in.lines))
	if !ok || today <= timely || in.frequency == FrequencyVoid {
		return nil
	}
	reason, ok := payer.LateClaims.Electronic(given.code)
	if !ok {
		return errLate
	}
	endsOn := reason.EndsOn
	if window.forReview {
		if _, ok := payer.LateReview.Cause(given.cause); !ok {
			return errWindowClosed
		}
		endsOn = payer.LateReview.SendBy
	}
	if by, ok := endsOn(given.endedOn); !ok || today > by {
		return errLate
	}
	return nil
}

// reviewOf is the payer's review route, nil until the Claim is past the final
// window. The payer's denial for that is told from one for the filing window
// by its day.
func reviewOf(payer payerrates.Payer, lines []Line, today string, got returned) *Review {
	final, over := isPastFinal(payer.Filing, lines, today)
	route := payer.LateReview
	if !over || route == nil {
		return nil
	}
	review := &Review{Name: route.Name, For: route.For, Needs: route.Needs, Days: route.Days, SendTo: route.SendTo, Form: route.Form, FormURL: route.FormURL}
	for _, by := range route.AskBy {
		review.AskBy = append(review.AskBy, ReviewChannel(by))
	}
	deniedAsOver := payer.LateClaims != nil && slices.ContainsFunc(got.adjustments, func(a adjustment) bool { return a.Code == payer.LateClaims.TimelinessCode })
	deniedAsOver = deniedAsOver || (got.paper != nil && got.paper.answer == AnswerDeniedTooLate)
	if day, err := time.Parse(time.DateOnly, got.paidOn); err == nil && got.paidOn > final && deniedAsOver {
		review.RequestBy = day.AddDate(0, 0, route.Days).Format(time.DateOnly)
		review.deniedOn, review.lastDay = got.paidOn, review.RequestBy
	}
	return review
}
