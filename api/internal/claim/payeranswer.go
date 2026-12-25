package claim

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// PayerAnswer is what a payer said about a Claim it paid $0.00 on.
type PayerAnswer string

// The two answers that settle a Claim paid $0.00.
const (
	AnswerDenied     PayerAnswer = "denied"
	AnswerPaidAtZero PayerAnswer = "paid_at_zero"
)

// The refusals recording a payer's spoken answer gives.
const (
	MsgNoAnswerToRecord  = "What the payer said can be recorded once it paid $0.00 and a status check did not say if it denied the Claim"
	MsgAnswerNeeded      = "Choose what the payer said"
	MsgSpokeToNeeded     = "Enter who you spoke to"
	MsgSpokeToLong       = "Keep who you spoke to to 100 characters or fewer"
	MsgReferenceLong     = "Keep the call reference to 100 characters or fewer"
	MsgCallDayNeeded     = "Enter the day of the call"
	MsgCallDayFuture     = "The day of the call must be today or in the past"
	MsgAnsweredSinceSent = "The payer answered again after this correction was opened. Drop this correction, then take the next step the Claim shows"
	msgCallDayEarly      = "The day of the call must be on or after the day the payer's payment details came: "
	maxCallDetail        = 100

	fieldAnswer     = "answer"
	fieldSpokeTo    = "spokeTo"
	fieldReference  = "reference"
	fieldAnsweredOn = "answeredOn"
)

// PayerAnswerRequest is a payer's answer given by phone. Reference is the
// payer's own number for the call, where it gave one.
type PayerAnswerRequest struct {
	Answer     PayerAnswer `json:"answer"`
	SpokeTo    string      `json:"spokeTo"`
	AnsweredOn string      `json:"answeredOn"`
	Reference  string      `json:"reference"`
}

// SpokenAnswer is an answer the payer gave by phone or on a paper remittance,
// typed in by a Staff member. It is never one the payer sent.
type SpokenAnswer struct {
	GivenBy AnswerSource `json:"givenBy"`
	Answer  PayerAnswer  `json:"answer"`
	// SpokeTo and Reference are empty once an erased Client's hold has ended.
	SpokeTo    string `json:"spokeTo"`
	AnsweredOn string `json:"answeredOn"`
	Reference  string `json:"reference,omitempty"`
	// PaidCents and Reason are what a paper remittance said. Reason is empty
	// once an erased Client's hold has ended.
	PaidCents *int64 `json:"paidCents,omitempty"`
	Reason    string `json:"reason,omitempty"`
	// ClaimNumber is the payer's claim number from a paper remittance.
	ClaimNumber    string `json:"claimNumber,omitempty"`
	RecordedByName string `json:"recordedByName"`
	RecordedOn     string `json:"recordedOn"`
	// Replaced is true once a later answer stands in its place.
	Replaced bool `json:"replaced"`
	// SentSince is the answer the payer sent electronically in its place.
	SentSince *SentAnswer `json:"sentSince,omitempty"`
}

// SentAnswer is a status answer or a remittance from the payer itself.
type SentAnswer struct {
	On string `json:"on"`
	// Status is the payer's words, absent for a remittance.
	Status    string `json:"status,omitempty"`
	PaidCents *int64 `json:"paidCents,omitempty"`
	// IsRemittance says it was a remittance where PaidCents is closed to the
	// reader.
	IsRemittance bool `json:"isRemittance,omitzero"`
}

// isSpokenFor is whether a person may say what the payer answered by phone: the
// payer's own answers leave the version undecided, and a status check has been
// tried since the payment, or the payer takes none.
func (d decision) isSpokenFor(payer payerrates.Payer) bool {
	isOpen := d.spoken || d.verdict == verdictUnsaid || d.verdict == verdictTakenBack
	return isOpen && (d.checkedSince || !takesStatusCheck(payer))
}

// RecordPayerAnswerHandler records what the payer said by phone about a Claim
// it paid $0.00 on, with who said it, the day and the payer's call reference.
// It settles the Claim as a status answer would until the payer sends one, or
// another remittance (#3929). It sends nothing and moves no date.
func RecordPayerAnswerHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var req PayerAnswerRequest
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		view, ok := lockedView(ctx, w, c)
		if !ok {
			return
		}
		if !view.ClaimStatus.CanRecordAnswer {
			refuse(w, MsgNoAnswerToRecord)
			return
		}
		req.SpokeTo, req.Reference = strings.TrimSpace(req.SpokeTo), strings.TrimSpace(req.Reference)
		field, message, err := req.wrong(ctx, c.Tx, c.PracticeID, view.VersionID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if message != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
			return
		}
		if _, err := c.Tx.ExecContext(ctx,
			`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, answer, spoke_to, call_reference, answered_on, recorded_by, recorded_at)
			 VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7, $8, $9)`,
			c.PracticeID, view.ClaimID, view.VersionID, req.Answer, req.SpokeTo, req.Reference, req.AnsweredOn, c.StaffID, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimPayerAnswerRecorded,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffGivenBy: GivenByPhone, fieldAnswer: req.Answer,
				fieldSpokeTo: req.SpokeTo, fieldReference: req.Reference, fieldAnsweredOn: req.AnsweredOn}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"))
}

// wrong is the first field at fault and why, both empty when the answer holds.
func (req PayerAnswerRequest) wrong(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (field, message string, err error) {
	switch {
	case req.Answer != AnswerDenied && req.Answer != AnswerPaidAtZero:
		return fieldAnswer, MsgAnswerNeeded, nil
	case req.SpokeTo == "":
		return fieldSpokeTo, MsgSpokeToNeeded, nil
	case utf8.RuneCountInString(req.SpokeTo) > maxCallDetail:
		return fieldSpokeTo, MsgSpokeToLong, nil
	case utf8.RuneCountInString(req.Reference) > maxCallDetail:
		return fieldReference, MsgReferenceLong, nil
	case !isDay(req.AnsweredOn):
		return fieldAnsweredOn, MsgCallDayNeeded, nil
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return "", "", wrap(err)
	}
	var paid time.Time
	if err := tx.QueryRowContext(ctx, `SELECT max(received_at) FROM claim_payments WHERE version_id = $1`, versionID).Scan(&paid); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", wrap(err)
	}
	came := string(practicetimezone.DayOf(paid, zone))
	switch {
	case req.AnsweredOn > string(practicetimezone.DayOf(clock.Now(ctx), zone)):
		return fieldAnsweredOn, MsgCallDayFuture, nil
	case req.AnsweredOn < came:
		return fieldAnsweredOn, msgCallDayEarly + prettyDate(came), nil
	}
	return "", "", nil
}

func isDay(text string) bool {
	_, err := time.Parse(time.DateOnly, text)
	return err == nil
}

const spokenAnswers = `
SELECT a.given_by, a.paid_cents, COALESCE(a.denial_reason, ''), COALESCE(a.payer_claim_number, ''), a.answer, COALESCE(a.spoke_to, ''), a.answered_on::text, COALESCE(a.call_reference, ''), COALESCE(s.name, $2), a.recorded_at,
        EXISTS (SELECT 1 FROM claim_payer_answers b WHERE b.version_id = a.version_id AND (b.recorded_at, b.id) > (a.recorded_at, a.id)),
        sent.at, sent.words, sent.paid_cents
   FROM claim_payer_answers a
   LEFT JOIN staff s ON s.id = a.recorded_by AND s.deleted_at IS NULL
   LEFT JOIN LATERAL (
        SELECT k.checked_at AS at, concat_ws(': ', k.category, k.status) AS words, NULL::bigint AS paid_cents FROM claim_status_checks k
         WHERE k.version_id = a.version_id AND k.checked_at >= a.recorded_at AND k.category_code IN ('` + checkedPaid + `', '` + checkedDenied + `')
           AND (a.given_by = 'phone' OR (k.checked_at > a.recorded_at AND k.category_code = ` + claimmoney.PaperDenies + `))
        UNION ALL
        SELECT p.received_at, '', p.paid_cents FROM claim_payments p WHERE p.version_id = a.version_id AND CASE a.given_by WHEN 'paper' THEN p.status_code <> '` + reversalStatus + `' ELSE p.received_at > a.recorded_at END
         ORDER BY at DESC LIMIT 1) sent ON true
  WHERE a.claim_id = $1 ORDER BY a.recorded_at DESC, a.id DESC`

// loadSpokenAnswers is every answer recorded for a Claim, newest first, each
// with the answer the payer has sent since for the same version.
func loadSpokenAnswers(ctx context.Context, tx *sql.Tx, practiceID, claimID string) ([]SpokenAnswer, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, wrap(err)
	}
	rows, err := tx.QueryContext(ctx,
		spokenAnswers, claimID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var out []SpokenAnswer
	for rows.Next() {
		var a SpokenAnswer
		var recorded time.Time
		var at sql.NullTime
		var words sql.NullString
		var cents *int64
		if err := rows.Scan(&a.GivenBy, &a.PaidCents, &a.Reason, &a.ClaimNumber, &a.Answer, &a.SpokeTo, &a.AnsweredOn, &a.Reference, &a.RecordedByName, &recorded, &a.Replaced, &at, &words, &cents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		a.RecordedOn = string(practicetimezone.DayOf(recorded, zone))
		if at.Valid {
			a.Replaced = true
			a.SentSince = &SentAnswer{On: string(practicetimezone.DayOf(at.Time, zone)), Status: words.String, PaidCents: cents}
		}
		out = append(out, a)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return out, wrap(rows.Err())
}

// isAnsweredSince is whether the payer's answer no longer supports the draft of
// a correction: it calls for another way to send or gives another number for
// the paid Claim, or the answer the draft was opened on was replaced by one that
// settles nothing.
func isAnsweredSince(ctx context.Context, tx *sql.Tx, payer payerrates.Payer, in statusInput, decisions []decision) (bool, error) {
	if len(decisions) == 0 || resendOf(payer, decisions).frequency != in.frequency {
		return true, nil
	}
	var names, corrects bool
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(payer_claim_number, '') = $3, COALESCE(corrects_version_id = $2, false) FROM claim_versions WHERE id = $1`,
		in.versionID, decisions[0].versionID, resendOf(payer, decisions).payerNumber).Scan(&names, &corrects); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, wrap(err)
	}
	isUnsettled := decisions[0].verdict == verdictUnsaid || decisions[0].verdict == verdictTakenBack
	return !names || (isUnsettled && corrects), nil
}
