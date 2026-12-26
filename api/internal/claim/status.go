package claim

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/practicetimezone"
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
)

// State is where a Claim stands.
type State string

// ActionCode names the one action a status offers.
type ActionCode string

// The states a Claim stands in, derived from its newest version and what came
// back (spec #3461, user story 59).
const (
	StateNotSent     State = "not_sent"
	StateNotAccepted State = "not_accepted"
	StateWithPayer   State = "with_payer"
	StatePaid        State = "paid"
	StatePaidInPart  State = "paid_in_part"
	StateNotPaid     State = "not_paid"
	StateCannotSend  State = "cannot_send_again"
	StateVoided      State = "voided"
	// StateClosed is a Claim whose Visits have all gone to another Payer (#4080)
	// or were removed (#4101).
	StateClosed State = "closed"
)

// The one action a status offers. The screen turns a code it can act on into a
// button and shows the rest as words.
const (
	ActionSend        ActionCode = "send"
	ActionSendAgain   ActionCode = "send_again"
	ActionRefile      ActionCode = "refile"
	ActionCheckStatus ActionCode = "check_status"
	ActionCorrect     ActionCode = "correct"
)

const (
	adjustmentContractual = "45"
	adjustmentPatient     = "PR"
	labelCheckStatus      = "Check status"
	msgNoReason           = "The payer did not say why. Call the payer to find out."
)

// StatusAction is the one next step.
type StatusAction struct {
	Code ActionCode `json:"code"`
	Text string     `json:"text"`
}

// StatusDeadline is the one date to act by, from the rates file.
type StatusDeadline struct {
	Label string `json:"label"`
	Date  string `json:"date"`
	// Note says whose rule the date is where the Practice's contract can set
	// another, absent where none can.
	Note string `json:"note,omitempty"`
}

// StatusCheck is the newest answer to "Check status".
type StatusCheck struct {
	CheckedAt time.Time `json:"checkedAt"`
	Found     bool      `json:"found"`
	Text      string    `json:"text"`

	category string
}

// Standing is where a Claim stands: one label, one reason in plain words,
// one action and one deadline. Action and Deadline are absent where there is
// nothing to do or the rates file states no date.
type Standing struct {
	State         State           `json:"state"`
	Label         string          `json:"label"`
	Since         string          `json:"since,omitempty"`
	Reason        string          `json:"reason"`
	Action        *StatusAction   `json:"action,omitzero"`
	Deadline      *StatusDeadline `json:"deadline,omitzero"`
	TriesLeft     *int            `json:"correctionsLeft,omitempty"`
	PaidCents     *int64          `json:"paidCents,omitempty"`
	ExpectedCents int64           `json:"expectedCents,omitzero"`
	LastCheck     *StatusCheck    `json:"lastCheck,omitzero"`
	// AnswerWaits is true where the payer has answered a Claim DoulaCloud has no
	// record of going to it. The answer shows once that is recorded (#4375).
	AnswerWaits bool `json:"answerWaits,omitzero"`
	// CanVoid is true when a payment stands on the Claim, even one of zero, so
	// a person may withdraw it (#3863).
	CanVoid bool `json:"canVoid"`
	// CanRecordAnswer is true when the payer paid $0.00 and its own answers do
	// not say if that is a denial, so a person may record what it said by phone.
	CanRecordAnswer bool `json:"canRecordAnswer,omitzero"`
	// CanCheckStatus is true while what the payer said by phone stands alone, so
	// a status check can still replace it.
	CanCheckStatus bool `json:"canCheckStatus,omitzero"`
	// PaperAnswer is what recording an answer that came on paper asks, absent
	// where the Claim was not mailed or the payer has sent its answer (#4234).
	PaperAnswer *PaperQuestion `json:"paperAnswer,omitzero"`
	// Review is where to ask for a Claim that can no longer be sent, absent
	// where the payer's rules on file give no route (#3866).
	Review *Review `json:"review,omitzero"`

	isUnsettled  bool
	reach        reach
	leaving      leaving
	doulaChanges map[string]DoulaChange
}

func (s Standing) offers(code ActionCode) bool { return s.Action != nil && s.Action.Code == code }

type statusInput struct {
	zone                                      *time.Location
	practiceID, claimID, versionID, frequency string
	versionStatus                             Status
	follows                                   bool
	lines                                     []Line
	submission                                *Submission
}

type returned struct {
	ackFound     bool
	ackAccepted  bool
	ackMessages  []acknowledgmentMessage
	paid         int64
	paymentCount int
	paidOn       string
	adjustments  []adjustment
	remarks      []string
	// paper is set where what came back was typed from a paper remittance.
	paper *paperAnswer
	// isAmountClosed leaves the figure out of the words about a payment.
	isAmountClosed bool
}

// paidOnWords is the sentence that says a payment came.
func (r returned) paidOnWords() string {
	if r.isAmountClosed {
		return "The payer paid on " + prettyDate(r.paidOn) + "."
	}
	return "The payer paid " + dollars(r.paid) + " on " + prettyDate(r.paidOn) + "."
}

func dollars(cents int64) string {
	return fmt.Sprintf("$%d.%02d", cents/100, cents%100)
}

func prettyDate(date string) string {
	t, err := time.Parse(time.DateOnly, date)
	if err != nil {
		// coverage:ignore reason: every date given here is a YYYY-MM-DD the database or the rates file wrote
		return date
	}
	return t.Format("Jan 2, 2006")
}

func expectedTotal(lines []Line) int64 {
	var total int64
	for _, l := range lines {
		if l.ExpectedCents != nil {
			total += int64(*l.ExpectedCents)
		}
	}
	return total
}

func earliestService(lines []Line) string {
	first := ""
	for _, l := range lines {
		if first == "" || l.ServiceDate < first {
			first = l.ServiceDate
		}
	}
	return first
}

const returnedPayments = `SELECT p.paid_cents, p.adjustments, p.remark_codes, (` + claimmoney.PaymentDay + `)::text
		   FROM claim_payments p WHERE p.version_id = $1 ORDER BY p.received_at, p.status_code <> '` + reversalStatus + `', p.id`

func loadReturned(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (returned, error) {
	r := returned{isAmountClosed: amountsClosed(ctx)}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return r, wrap(err)
	}
	var messages []byte
	err = tx.QueryRowContext(ctx,
		`SELECT a.accepted, a.messages FROM claim_acknowledgments a WHERE a.version_id = $1 AND `+payersAnswer+` ORDER BY a.received_at DESC, a.id DESC LIMIT 1`, versionID,
	).Scan(&r.ackAccepted, &messages)
	switch {
	case err == nil:
		r.ackFound = true
		if err := json.Unmarshal(messages, &r.ackMessages); err != nil {
			// coverage:ignore reason: the column is written by this package as a JSON array
			return r, wrap(err)
		}
	case !errors.Is(err, sql.ErrNoRows):
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return r, wrap(err)
	}

	rows, err := tx.QueryContext(ctx,
		returnedPayments, versionID, zone.String())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return r, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var cents int64
		var adjustments, remarks []byte
		var paidOn string
		if err := rows.Scan(&cents, &adjustments, &remarks, &paidOn); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return r, wrap(err)
		}
		r.paid += cents
		r.paymentCount++
		r.paidOn = paidOn
		if err := appendCodes(&r, adjustments, remarks); err != nil {
			// coverage:ignore reason: the columns are written by this package as JSON arrays
			return r, err
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return r, wrap(err)
	}
	_ = rows.Close()
	if err := r.addPaperAnswer(ctx, tx, versionID); err != nil || r.paper != nil {
		return r, err
	}

	lineRows, err := tx.QueryContext(ctx,
		`SELECT pl.adjustments, pl.remark_codes
		   FROM claim_payment_lines pl
		   JOIN claim_payments p ON p.id = pl.payment_id
		   LEFT JOIN claim_lines cl ON cl.id = pl.line_id
		  WHERE p.version_id = $1
		  ORDER BY p.received_at, cl.position NULLS LAST, pl.control_number`, versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return r, wrap(err)
	}
	defer func() { _ = lineRows.Close() }()
	for lineRows.Next() {
		var adjustments, remarks []byte
		if err := lineRows.Scan(&adjustments, &remarks); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return r, wrap(err)
		}
		if err := appendCodes(&r, adjustments, remarks); err != nil {
			// coverage:ignore reason: the columns are written by this package as JSON arrays
			return r, err
		}
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return r, wrap(lineRows.Err())
}

func appendCodes(r *returned, adjustments, remarks []byte) error {
	var a []adjustment
	var codes []string
	if err := json.Unmarshal(adjustments, &a); err != nil {
		// coverage:ignore reason: the column is written by this package as a JSON array
		return wrap(err)
	}
	if err := json.Unmarshal(remarks, &codes); err != nil {
		// coverage:ignore reason: the column is written by this package as a JSON array
		return wrap(err)
	}
	r.adjustments = append(r.adjustments, a...)
	r.remarks = append(r.remarks, codes...)
	return nil
}

// reasonFor is the one reason a payer's codes give, in plain words: the first
// adjustment that is not the ordinary cut to the payer's own rate, or that
// cut when it is all there is. A code the rates file has no words for is
// shown with the payer's own wording beside it, never alone.
func reasonFor(file payerrates.File, r returned) string {
	if r.paper != nil {
		return r.paperReason()
	}
	var chosen *adjustment
	for i := range r.adjustments {
		if r.adjustments[i].Code != adjustmentContractual {
			chosen = &r.adjustments[i]
			break
		}
	}
	if chosen == nil && len(r.adjustments) > 0 {
		chosen = &r.adjustments[0]
	}
	if chosen == nil {
		return ""
	}
	var reason string
	if known, ok := file.Adjustment(payerrates.CARC, chosen.Code); ok {
		reason = known.Plain
	} else {
		reason = "The payer gave code " + chosen.Code + ", which DoulaCloud has no plain words for yet."
		if chosen.Description != "" {
			reason += " The payer says: " + chosen.Description
		} else if words := payerWords(r.ackMessages); words != "" {
			reason += " The payer says: " + words
		}
	}
	for _, code := range r.remarks {
		if known, ok := file.Adjustment(payerrates.RARC, code); ok {
			return reason + " " + known.Plain
		}
	}
	return reason
}

// payerWords is what the payer wrote. Of an answer that refuses the Claim, it is
// only the refusal: the same answer can say elsewhere that the Claim arrived.
func payerWords(messages []acknowledgmentMessage) string {
	refused := func(m acknowledgmentMessage) bool {
		return clearinghouse.StatusMessage{CategoryCode: m.CategoryCode}.Refused()
	}
	onlyRefusals := slices.ContainsFunc(messages, refused)
	var words []string
	for _, m := range messages {
		if onlyRefusals && !refused(m) {
			continue
		}
		if m.Message != "" && !slices.Contains(words, m.Message) {
			words = append(words, m.Message)
		}
	}
	return strings.Join(words, "; ")
}

// deriveStatus is the Claim's standing, derived on every read from the newest
// version, its send and what came back. Nothing is stored, so a corrected
// rates file corrects what is shown.
func deriveStatus(ctx context.Context, tx *sql.Tx, in statusInput) (Standing, error) {
	decisions, err := loadDecisions(ctx, tx, in.claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Standing{}, err
	}
	st, err := deriveStanding(ctx, tx, in, decisions)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	st.CanVoid = canVoid(in, st, decisions)
	if st.doulaChanges, err = doulaChanges(ctx, tx, in, decisions); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	st = afterDoulaChange(in, st)
	if st.reach, err = reachOf(ctx, tx, in.claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	st.leaving = leavingOf(in, st, decisions)
	st = afterLeaving(in, st, decisions)
	if st.reach.closed {
		st = closeErased(st, in)
	}
	return st, nil
}

func deriveStanding(ctx context.Context, tx *sql.Tx, in statusInput, decisions []decision) (Standing, error) {
	st := Standing{ExpectedCents: expectedTotal(in.lines)}
	file := payerrates.Must()
	var payer payerrates.Payer
	if len(in.lines) > 0 {
		payer, _ = file.Payer(in.lines[0].PayerID)
	}
	zone, err := practicetimezone.Load(ctx, tx, in.practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Standing{}, wrap(err)
	}
	in.zone = zone
	today := string(practicetimezone.DayOf(clock.Now(ctx), zone))
	window, err := windowOf(ctx, tx, in, payer, today)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	bounded := func(st Standing, label string) Standing {
		review := reviewOf(payer, in.lines, today, returned{})
		if window.noReview {
			review = nil
		}
		if window.closed != "" {
			return cannotSend(st, label, window.closed, review)
		}
		if window.forReview {
			st = forReview(st, payer.Filing, in.lines, review)
		}
		st.Deadline = window.deadline
		return st
	}

	notSent := func(reason string, action *StatusAction) (Standing, error) {
		st.State, st.Label, st.Reason, st.Action = StateNotSent, labelNotSent, reason, action
		label := labelCannotSend
		if in.versionStatus == StatusDraft {
			label = labelCannotSendYet
		}
		return bounded(st, label), nil
	}
	switch {
	case in.versionStatus == StatusDraft && in.frequency == FrequencyVoid:
		return notSent("", &StatusAction{Code: ActionSend, Text: "Send the withdrawal"})
	case in.versionStatus == StatusDraft && in.follows:
		return deriveCorrectionDraft(ctx, tx, in, bounded(st, labelCannotSend), payer, today, decisions)
	case in.versionStatus == StatusDraft:
		return notSent("", &StatusAction{Code: ActionSend, Text: "Send the Claim"})
	}
	sub := in.submission
	switch {
	case sub == nil || sub.Status == SubmissionSending:
		st.State, st.Label, st.Deadline = StateNotSent, labelNotSent, window.deadline
		st.Reason = "The Claim is on its way to the clearinghouse. This takes a few minutes."
		return st, nil
	case sub.Status == SubmissionFailed:
		return notSent("The Claim did not reach the clearinghouse. Nothing was filed.", &StatusAction{Code: ActionSendAgain, Text: "Send again"})
	case sub.Status == SubmissionNotSent:
		reason := "The clearinghouse refused the Claim before the payer saw it."
		if len(sub.NotSentReasons) > 0 {
			reason = "The clearinghouse refused the Claim before the payer saw it: " + strings.Join(sub.NotSentReasons, "; ") + "."
		}
		return notSent(reason,
			&StatusAction{Code: ActionRefile, Text: "Fix what is listed, then file it again"})
	}

	got, err := loadReturned(ctx, tx, in.practiceID, in.versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	var since *time.Time
	if err := tx.QueryRowContext(ctx, `SELECT frozen_at FROM claim_versions WHERE id = $1`, in.versionID).Scan(&since); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, wrap(err)
	}
	last, asked, err := loadLastCheck(ctx, tx, in.versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	if asked {
		st.LastCheck = &last
	}

	st.PaperAnswer = paperQuestion(in, payer, got, today)
	withdrawn := false
	if in.frequency == FrequencyVoid {
		if withdrawn, err = loadWithdrawn(ctx, tx, in.claimID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return st, err
		}
	}

	switch {
	case in.frequency == FrequencyVoid && !withdrawn && got.paymentCount > 0:
		return withdrawalUnsettled(st, payer, in.zone), nil
	case in.frequency == FrequencyVoid && !withdrawn:
		st.State, st.Label = StateWithPayer, "Withdrawal sent"
		st.Reason = "The payer has the withdrawal and has not answered it yet. Until it does, the Visits stay on this Claim."
		return st, nil
	case in.frequency == FrequencyVoid:
		st.State, st.Label = StateVoided, "Withdrawn"
		st.Reason = "You withdrew this Claim, and the payer accepted the withdrawal."
		if since != nil {
			st.Reason = "You withdrew this Claim on " + prettyDate(string(practicetimezone.DayOf(*since, in.zone))) + ", and the payer accepted the withdrawal."
		}
		return st, nil
	case got.paymentCount > 0:
		return derivePaid(ctx, tx, in, st, got, file, payer, decisions)
	case got.ackFound && !got.ackAccepted:
		st.State, st.Label = StateNotAccepted, "Not accepted"
		st.Reason = payerWords(got.ackMessages)
		if st.Reason == "" {
			st.Reason = msgNoReason
		}
		st.Action = &StatusAction{Code: ActionRefile, Text: "Fix it and file again"}
		return bounded(st, labelCannotSend), nil
	}
	st.State = StateWithPayer
	st.Label = "With " + payer.Name
	if since != nil {
		st.Since = prettyDate(string(practicetimezone.DayOf(*since, in.zone)))
	}
	st.Reason = "The payer has the Claim and has not paid it yet."
	if sub.ReviewCause != "" {
		st.Reason = "The payer has the Claim and has not denied it yet. The review needs that denial."
	}
	if sub.MailedOn != "" {
		st.Since, st.Reason = prettyDate(sub.MailedOn), "Mailed. No answer from the payer yet."
	}
	if asked {
		st.Reason = last.words(in.zone)
	}
	st.Action = &StatusAction{Code: ActionCheckStatus, Text: labelCheckStatus}
	return st, nil
}

// withdrawalUnsettled is a withdrawal the payer answered without saying if it
// took it. A person can ask, or withdraw the Claim again.
func withdrawalUnsettled(st Standing, payer payerrates.Payer, zone *time.Location) Standing {
	st.State, st.Label, st.isUnsettled = StateWithPayer, "Withdrawal not settled", true
	st.Reason = "The payer answered the withdrawal and did not say if it accepted it. The Visits stay on this Claim."
	if !takesStatusCheck(payer) {
		st.Reason += " Ask " + payer.Name + ". It takes no status checks from DoulaCloud."
		return st
	}
	if st.LastCheck != nil {
		st.Reason += " " + st.LastCheck.words(zone)
	}
	st.Action = &StatusAction{Code: ActionCheckStatus, Text: labelCheckStatus}
	return st
}

func (c StatusCheck) words(zone *time.Location) string {
	return "Last checked " + prettyDate(string(practicetimezone.DayOf(c.CheckedAt, zone))) + ". " + c.Text
}

func derivePaid(ctx context.Context, tx *sql.Tx, in statusInput, st Standing, got returned, file payerrates.File, payer payerrates.Payer, decisions []decision) (Standing, error) {
	paid, filing := got.paid, payer.Filing
	st.PaidCents = &paid
	reason := reasonFor(file, got)
	decided := decisions[0].verdict
	st.CanRecordAnswer = decisions[0].isSpokenFor(payer)
	st.CanCheckStatus = (decisions[0].spoken || got.paper != nil) && takesStatusCheck(payer)
	switch {
	case paid > 0 && paid >= st.ExpectedCents:
		st.State, st.Label = StatePaid, "Paid"
		st.Reason = got.paidOnWords()
		if over := paid - st.ExpectedCents; over > 0 && allExpected(in.lines) && !got.isAmountClosed {
			st.Reason = "The payer paid " + dollars(paid) + " on " + prettyDate(got.paidOn) + ", " + dollars(over) + " more than expected."
		}
		return needsPaperNumber(st, got, decisions, payer), nil
	case decided == verdictPaid:
		st.State, st.Label = StatePaidInPart, "Paid in part"
		if !got.isAmountClosed {
			st.Label += " (" + dollars(paid) + " of " + dollars(st.ExpectedCents) + ")"
		}
	default:
		st.State, st.Label = StateNotPaid, "Not paid"
	}
	if reason == "" {
		reason = msgNoReason
	}
	if decided == verdictTakenBack {
		reason = "The payer took back its payment on " + prettyDate(got.paidOn) + "."
	}
	st.Reason = reason

	corrections, err := correctionsSpent(ctx, tx, in.claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	today := string(practicetimezone.DayOf(clock.Now(ctx), in.zone))
	if filing != nil && filing.CorrectionTries > 0 {
		left := max(filing.CorrectionTries-corrections, 0)
		st.TriesLeft = &left
	}
	review := reviewOf(payer, in.lines, today, got)
	_, isPaymentStanding := lastPaid(decisions)
	final, over := isPastFinal(filing, in.lines, today)
	if over && !isPaymentStanding {
		isTaken, err := reviewTakes(ctx, tx, payer, in)
		switch {
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return st, err
		case !isTaken:
			return cannotSend(st, labelCannotSend, finalClosed(final), nil), nil
		case review.RequestBy != "":
			steps, err := loadReviewSteps(ctx, tx, in.practiceID, in.claimID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return st, err
			}
			return underReview(st, review, steps, final, today), nil
		}
		st = forReview(st, filing, in.lines, review)
	}
	if by, ok := filing.CorrectBy(got.paidOn, earliestService(in.lines)); ok {
		if final != "" && !isPaymentStanding && !over {
			by = min(by, final)
		}
		st.Deadline = correctionDeadline(payer, by, today)
		if by < today && filing.Binding() != nil {
			return cannotSend(st, labelCannotSend, correctionClosed(by), review), nil
		}
	}
	if st.TriesLeft != nil && *st.TriesLeft == 0 {
		return cannotSend(st, labelCannotSend, triesSpent(payer), review), nil
	}
	if (decided == verdictUnsaid || decided == verdictTakenBack) && !takesStatusCheck(payer) {
		st.Reason += " Ask " + payer.Name + " if it denied this Claim or paid it at $0.00. It takes no status checks from DoulaCloud."
		return st, nil
	}
	if decided == verdictUnsaid || decided == verdictTakenBack {
		st.Reason += " Check status to find out if the payer denied this Claim or paid it at $0.00."
		if st.LastCheck != nil {
			st.Reason += " " + st.LastCheck.words(in.zone)
		}
		st.Action = &StatusAction{Code: ActionCheckStatus, Text: labelCheckStatus}
		return st, nil
	}
	if got.paper != nil && decided == verdictPaid && decisions[0].payerNumber == "" {
		return needsPaperNumber(st, got, decisions, payer), nil
	}
	if next := resendOf(payer, decisions); next.refusal != "" {
		st.Reason += " " + next.refusal + "."
		return st, nil
	}
	st.Action = &StatusAction{Code: ActionCorrect, Text: "Correct and send again"}
	return st, nil
}

// forReview marks a Claim past the final window that can still go, only for the
// denial the payer's review needs.
func forReview(st Standing, filing *payerrates.Filing, lines []Line, review *Review) Standing {
	final, _ := filing.FinalBy(earliestService(lines))
	st.Review = review
	st.Reason = strings.TrimSpace(finalClosed(final) + " The payer will deny this Claim, and the " + review.Name + " needs that denial first. " + st.Reason)
	return st
}

func allExpected(lines []Line) bool {
	return !slices.ContainsFunc(lines, func(l Line) bool { return l.ExpectedCents == nil })
}

func triesSpent(payer payerrates.Payer) string {
	spent := fmt.Sprintf("No corrections left. DoulaCloud's limit: %d corrections of a Claim.", payer.Filing.CorrectionTries)
	if accepts := payer.Filing.PayerAccepts; accepts != nil {
		spent += fmt.Sprintf(" %s's limit today: %d.", payer.Name, accepts.Corrections)
	}
	return spent
}

func cannotSend(st Standing, label, why string, review *Review) Standing {
	st.State, st.Label, st.Reason = StateCannotSend, label, strings.TrimSpace(why+" "+st.Reason)
	st.Action, st.Deadline, st.Review = nil, nil, review
	return st
}

func loadLastCheck(ctx context.Context, tx *sql.Tx, versionID string) (StatusCheck, bool, error) {
	var c StatusCheck
	var category, status sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT checked_at, found, category, status, COALESCE(category_code, '') FROM claim_status_checks WHERE version_id = $1 ORDER BY checked_at DESC, id DESC LIMIT 1`, versionID,
	).Scan(&c.CheckedAt, &c.Found, &category, &status, &c.category)
	if errors.Is(err, sql.ErrNoRows) {
		return c, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return c, false, wrap(err)
	}
	c.Text = "The payer has no record of this Claim yet."
	if words := strings.Join(nonEmpty(category.String, status.String), ": "); c.Found && words != "" {
		c.Text = words + "."
	}
	return c, true, nil
}

func nonEmpty(items ...string) []string {
	var out []string
	for _, item := range items {
		if item != "" {
			out = append(out, item)
		}
	}
	return out
}
