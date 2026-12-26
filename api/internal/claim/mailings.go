package claim

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// The refusals a second mailing or a corrected one gives (#4232).
const (
	MsgNoSecondMailing    = "Only a mailed Claim the payer has not answered can be recorded as mailed again"
	MsgMailingNotFound    = "Mailing not found"
	MsgMailedThatDay      = "A mailing on this day is already recorded"
	MsgMailedOnBeforeCare = "The day you mailed it must be on or after the last Visit on this Claim"
	diffMailingID         = "mailingId"
	diffBefore            = "before"
	diffAfter             = "after"
)

// MailingRecord is what a person recorded about one mailing: the day, why the
// Claim was late and when that delay ended, with who recorded it and on what
// day. The codes are the payer's own.
type MailingRecord struct {
	MailedOn        string `json:"mailedOn"`
	DelayReasonCode string `json:"delayReasonCode"`
	DelayReason     string `json:"delayReason"`
	DelayEndedOn    string `json:"delayEndedOn"`
	ReviewCauseCode string `json:"reviewCauseCode,omitempty"`
	ReviewCause     string `json:"reviewCause,omitempty"`
	RecordedOn      string `json:"recordedOn"`
	RecordedByName  string `json:"recordedByName"`

	id         string
	recordedAt time.Time
}

func (m MailingRecord) given() delay {
	return delay{code: m.DelayReasonCode, endedOn: m.DelayEndedOn, cause: m.ReviewCauseCode}
}

// Mailing is one time the Practice mailed a Claim. Before is what its record
// said until each correction of it, the newest first.
type Mailing struct {
	MailingID string          `json:"mailingId"`
	Says      MailingRecord   `json:"says"`
	Before    []MailingRecord `json:"before,omitempty"`
}

// MailingQuestion is what recording a mailing asks. Before is asked of one
// mailed on LastDay or earlier, or of any where LastDay is absent, and After of
// a later one, absent where a later one cannot be recorded.
type MailingQuestion struct {
	LastDay string `json:"lastDay,omitempty"`
	Before  *Late  `json:"before,omitzero"`
	After   *Late  `json:"after,omitzero"`
	// Again is true while a mailed Claim waits for its answer, so a second
	// mailing of it can be recorded.
	Again bool `json:"again,omitzero"`
}

// loadMailings is every mailing of a version that stands, the newest first.
func loadMailings(ctx context.Context, tx *sql.Tx, versionID string, lines []Line) ([]Mailing, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT f.id, COALESCE(f.corrects_id::text, ''), f.practice_id, f.mailed_on::text, f.recorded_at, COALESCE(s.name, $2), f.delay_reason,
		        COALESCE(f.review_cause, ''), f.delay_ended_on::text, v.frequency_code = $3
		   FROM claim_paper_filings f
		   JOIN claim_versions v ON v.id = f.version_id
		   LEFT JOIN staff s ON s.id = f.recorded_by AND s.deleted_at IS NULL
		  WHERE f.version_id = $1 ORDER BY f.recorded_at, f.id`, versionID, activity.DepartedStaffName, FrequencyCorrection)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	payer, _ := payerrates.Must().Payer(payerOf(lines))
	next := map[string]MailingRecord{}
	var out []Mailing
	var practiceID string
	for rows.Next() {
		var m MailingRecord
		var corrects string
		var isCorrection bool
		if err := rows.Scan(&m.id, &corrects, &practiceID, &m.MailedOn, &m.recordedAt, &m.RecordedByName, &m.DelayReasonCode,
			&m.ReviewCauseCode, &m.DelayEndedOn, &isCorrection); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		reason, _ := payer.LateClaims.OnPaper(m.DelayReasonCode, isCorrection)
		m.DelayReason = reason.Label
		if cause, ok := payer.LateReview.Cause(m.ReviewCauseCode); ok {
			m.ReviewCause = cause.Label
		}
		if corrects == "" {
			out = append(out, Mailing{MailingID: m.id, Says: m})
		} else {
			next[corrects] = m
		}
	}
	if err := rows.Err(); err != nil || len(out) == 0 {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, wrap(err)
	}
	_ = rows.Close()
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, wrap(err)
	}
	for i := range out {
		m := &out[i]
		for now, ok := next[m.Says.id]; ok; now, ok = next[m.Says.id] {
			m.Before = slices.Insert(m.Before, 0, m.Says)
			m.Says = now
		}
		m.Says.RecordedOn = string(practicetimezone.DayOf(m.Says.recordedAt, zone))
		for j := range m.Before {
			m.Before[j].RecordedOn = string(practicetimezone.DayOf(m.Before[j].recordedAt, zone))
		}
	}
	slices.SortStableFunc(out, func(a, b Mailing) int { return cmp.Compare(b.Says.MailedOn, a.Says.MailedOn) })
	return out, nil
}

func payerOf(lines []Line) string {
	if len(lines) == 0 {
		// coverage:ignore reason: only a Claim with Visits on it is recorded as mailed
		return ""
	}
	return lines[0].PayerID
}

// loadMailing is a version's newest mailing as what became of its send.
func loadMailing(ctx context.Context, tx *sql.Tx, versionID string, lines []Line) (Submission, bool, error) {
	mailings, err := loadMailings(ctx, tx, versionID, lines)
	if err != nil || len(mailings) == 0 {
		return Submission{}, false, err
	}
	newest := mailings[0].Says
	s := Submission{
		Status: SubmissionSent, RequestedAt: newest.recordedAt, RequestedBy: newest.RecordedByName, RecordedOn: newest.RecordedOn,
		MailedOn: newest.MailedOn, DelayReason: newest.DelayReason, Mailings: mailings,
	}
	if newest.ReviewCause != "" {
		s.ReviewCause, s.ReviewCauseOn = newest.ReviewCause, newest.DelayEndedOn
	}
	return s, true, nil
}

// asOf is ctx at noon of a day in the Practice's zone.
func asOf(ctx context.Context, zone *time.Location, day string) context.Context {
	noon := practicetimezone.Day(day).Start(zone).Add(12 * time.Hour)
	return clock.Into(ctx, func() time.Time { return noon })
}

// loadMailingQuestion is what recording a mailing of v asks now, nil where Late
// says it already or none can be recorded. canGo is whether v could still be
// sent but for the payer's days.
func loadMailingQuestion(ctx context.Context, tx *sql.Tx, v View, in statusInput, canGo bool) (*MailingQuestion, error) {
	isMailed := v.Submission != nil && v.Submission.MailedOn != ""
	isRefused := v.Submission != nil && v.Submission.Status == SubmissionNotSent
	if (!canGo && !isRefused && !isMailed) || len(v.Lines) == 0 || v.FrequencyCode == FrequencyVoid || v.ClaimStatus.reach.closed {
		return nil, nil //nolint:nilnil // nil is the answer "nothing to ask", which a caller reads as such
	}
	zone, err := practicetimezone.Load(ctx, tx, in.practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, wrap(err)
	}
	today := string(practicetimezone.DayOf(clock.Now(ctx), zone))
	payer, _ := payerrates.Must().Payer(payerOf(v.Lines))
	window, err := windowOf(ctx, tx, in, payer, today)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	q := MailingQuestion{LastDay: window.lastDay, Again: isMailed && v.ClaimStatus.State == StateWithPayer && v.ClaimStatus.PaidCents == nil}
	if !isMailed {
		if q.LastDay == "" {
			return nil, nil //nolint:nilnil // nil is the answer "Late says it", which a caller reads as such
		}
		then, err := deriveStatus(asOf(ctx, zone, q.LastDay), tx, in)
		if err != nil || then.State == StateCannotSend {
			return nil, err
		}
	}
	if q.Before, err = loadLate(ctx, tx, payer, in, cmp.Or(q.LastDay, today)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if isMailed && window.forReview && window.closed == "" {
		if q.After, err = loadLate(ctx, tx, payer, in, today); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
	}
	if q.Before == nil && q.After == nil {
		return nil, nil //nolint:nilnil // nil is the answer "nothing to ask", which a caller reads as such
	}
	return &q, nil
}

type mailingAct int

const (
	mailedFirst mailingAct = iota
	mailedAgain
	mailingCorrected
)

// mailingGiven checks what a person says about a mailing against the day it was
// mailed, never today: the payer's days, the Claim's Problems and the
// Certification Statements as they stood then. A day before the Claim was late
// counts as the first late one. It writes the refusal itself.
func mailingGiven(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, req MailingRequest, act mailingAct) (delay, bool) {
	wrong := func(field, message string) (delay, bool) {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
		return delay{}, false
	}
	failed := func() (delay, bool) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return delay{}, false
	}
	zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return failed()
	}
	today := string(practicetimezone.DayOf(clock.Now(ctx), zone))
	dates := serviceDates(view.Lines)
	switch {
	case !isDay(req.MailedOn):
		return wrong(fieldMailedOn, MsgMailedOnNeeded)
	case req.MailedOn > today:
		return wrong(fieldMailedOn, MsgMailedOnFuture)
	case req.MailedOn < dates[len(dates)-1]:
		return wrong(fieldMailedOn, MsgMailedOnBeforeCare)
	}
	payer, _ := payerrates.Must().Payer(payerOf(view.Lines))
	timely, _ := payer.Filing.Binding().TimelyBy(dates[0])
	day := max(req.MailedOn, string(practicetimezone.Day(timely).AddDays(1)))
	at, in := asOf(ctx, zone, day), view.input(c.PracticeID)

	closed := ""
	if act == mailedFirst {
		then, err := deriveStatus(at, c.Tx, in)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return failed()
		}
		if then.State == StateCannotSend {
			closed = then.Reason
		}
	} else {
		window, err := windowOf(ctx, c.Tx, in, payer, day)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return failed()
		}
		closed = window.closed
	}
	if closed != "" {
		return wrong(fieldMailedOn, closed)
	}
	if view.Status == StatusDraft {
		then, err := check(at, c.Tx, c.PracticeID, view)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return failed()
		}
		if i := slices.IndexFunc(then.Problems, stopsMailing); i >= 0 {
			refuse(w, MsgCannotSend+": "+then.Problems[i].Text)
			return delay{}, false
		}
	}
	if act != mailingCorrected && !statementHolds(at, w, c, view, true) {
		return delay{}, false
	}
	late, err := loadLate(ctx, c.Tx, payer, in, day)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	given, field, message := late.mailed(req, today)
	if message != "" {
		return wrong(field, message)
	}
	return *given, true
}

// isMailedThatDay is whether another mailing of the version is recorded for a
// day already.
func isMailedThatDay(mailings []Mailing, exceptID, day string) bool {
	return slices.ContainsFunc(mailings, func(m Mailing) bool { return m.MailingID != exceptID && m.Says.MailedOn == day })
}

// errAnswered is an act on a Claim that has written its own refusal.
var errAnswered = errors.New("claim: the request has its answer")

// mailingEndpoint is claimEndpoint for a mailing, which needs the claims
// agreement.
func mailingEndpoint(act claimAct[MailingRequest], more ...staffauth.Option) apierr.Endpoint[View] {
	return claimEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req MailingRequest) error {
		if !agreementHolds(ctx, w, c) {
			return errAnswered
		}
		return act(ctx, w, c, view, req)
	}, more...)
}

// claimAct changes a Claim as a request asks. It returns errAnswered where it
// has written its own refusal.
type claimAct[T any] func(context.Context, apierr.Reply[View], staffauth.Call, View, T) error

// claimEndpoint reads what a person says about a Claim, holds the Claim, and
// answers with it as act leaves it.
func claimEndpoint[T any](act claimAct[T], more ...staffauth.Option) apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var req T
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		view, ok := lockedView(ctx, w, c)
		if !ok {
			return
		}
		switch err := act(ctx, w, c, view, req); {
		case err == nil:
			writeView(w, r, c)
		case !errors.Is(err, errAnswered):
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
		}
	}, append([]staffauth.Option{staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Claim", "claimId")}, more...)...)
}

// RecordNextMailingHandler records that the Practice mailed a Claim another
// time, while the payer has not answered it (#4232). Both mailings stay, and
// the Claim's standing counts from the newest. It sends nothing, and the payer's
// answer finds the Claim by the same number.
func RecordNextMailingHandler() apierr.Endpoint[View] {
	return mailingEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req MailingRequest) error {
		if view.Mailing == nil || !view.Mailing.Again {
			refuse(w, MsgNoSecondMailing)
			return errAnswered
		}
		if isMailedThatDay(view.Submission.Mailings, "", req.MailedOn) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldMailedOn, MsgMailedThatDay)
			return errAnswered
		}
		given, ok := mailingGiven(ctx, w, c, view, req, mailedAgain)
		if !ok {
			return errAnswered
		}
		return keepMailing(ctx, c, view, given, req.MailedOn, nil)
	})
}

// CorrectMailingHandler puts right what was recorded about a mailing: a new
// record that names the one it corrects, with who corrected it and when. The
// Claim's version and number do not change (#4232).
func CorrectMailingHandler() apierr.Endpoint[View] {
	return mailingEndpoint(func(ctx context.Context, w apierr.Reply[View], c staffauth.Call, view View, req MailingRequest) error {
		var mailings []Mailing
		if view.Submission != nil {
			mailings = view.Submission.Mailings
		}
		i := slices.IndexFunc(mailings, func(m Mailing) bool { return m.MailingID == c.ID("mailingId") })
		if i < 0 {
			apierr.WriteError(w, MsgMailingNotFound, http.StatusNotFound)
			return errAnswered
		}
		if isMailedThatDay(mailings, mailings[i].MailingID, req.MailedOn) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldMailedOn, MsgMailedThatDay)
			return errAnswered
		}
		given, ok := mailingGiven(ctx, w, c, view, req, mailingCorrected)
		if !ok {
			return errAnswered
		}
		said := mailings[i].Says
		if given == said.given() && req.MailedOn == said.MailedOn {
			return nil
		}
		return correctMailing(ctx, c, view, mailings[i], given, req.MailedOn)
	}, staffauth.PathID("mailing", "mailingId"))
}

func correctMailing(ctx context.Context, c staffauth.Call, view View, m Mailing, given delay, mailedOn string) error {
	if _, err := insertMailing(ctx, c, view, given, mailedOn, m.Says.id); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimMailingCorrected,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffMailingID: m.MailingID, diffPayerID: payerOf(view.Lines),
			diffFrequency: view.FrequencyCode, diffBefore: mailingDiff(m.Says.given(), m.Says.MailedOn), diffAfter: mailingDiff(given, mailedOn)})
}

func mailingDiff(given delay, mailedOn string) map[string]string {
	return map[string]string{fieldMailedOn: mailedOn, fieldDelayReason: given.code, fieldDelayEndedOn: given.endedOn, fieldReviewCause: given.cause}
}

// MailingFacts is what an opened entry for a corrected mailing says to a Staff
// reader: each thing that changed, as it was and as it is, in plain words.
func MailingFacts(diff []byte) map[string]string {
	var fields struct {
		PayerID   string            `json:"payerId"`
		Frequency string            `json:"frequencyCode"`
		Before    map[string]string `json:"before"`
		After     map[string]string `json:"after"`
	}
	if err := json.Unmarshal(diff, &fields); err != nil {
		return nil
	}
	payer, _ := payerrates.Must().Payer(fields.PayerID)
	words := map[string]func(string) string{
		fieldMailedOn:     func(day string) string { return day },
		fieldDelayEndedOn: func(day string) string { return day },
		fieldDelayReason: func(code string) string {
			reason, _ := payer.LateClaims.OnPaper(code, fields.Frequency == FrequencyCorrection)
			return reason.Label
		},
		fieldReviewCause: func(code string) string {
			cause, _ := payer.LateReview.Cause(code)
			return cause.Label
		},
	}
	facts := map[string]string{}
	for key, say := range words {
		if before, after := fields.Before[key], fields.After[key]; before != after {
			facts[key+"Before"], facts[key+"After"] = say(before), say(after)
		}
	}
	return facts
}
