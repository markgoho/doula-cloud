package claim

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// The refusals recording a mailed Claim gives.
const (
	MsgNoMailingToRecord = "Only a Claim past its filing window, not sent yet, can be recorded as mailed"
	MsgReasonNotPaper    = "DoulaCloud can send a Claim with this reason. Send it instead"
	MsgMailedOnNeeded    = "Enter the day you mailed it"
	MsgMailedOnFuture    = "The day you mailed it must be today or in the past"
	MsgMailedOnEarly     = "The day you mailed it must be on or after the day the delay ended"
	fieldMailedOn        = "mailedOn"
)

// reachedPayer is whether version v went to its payer: the clearinghouse took
// it, or the Practice mailed it.
const reachedPayer = `(EXISTS (SELECT 1 FROM claim_submissions s WHERE s.version_id = v.id AND s.outcome = '` + outcomeAccepted + `')
	OR EXISTS (SELECT 1 FROM claim_paper_filings f WHERE f.version_id = v.id))`

// LatePaper is what goes in the envelope with a Claim mailed late. The Claim's
// own number goes in AccountField, so the payer's answer finds it.
type LatePaper struct {
	Form         string   `json:"form"`
	OrderFrom    string   `json:"orderFrom"`
	Cover        string   `json:"cover"`
	CoverURL     string   `json:"coverUrl"`
	AccountField string   `json:"accountField"`
	MailTo       []string `json:"mailTo"`
	// CorrectsNumber is the payer's number for the paid Claim a correction
	// replaces.
	CorrectsNumber string `json:"correctsNumber,omitempty"`
}

// MailingRequest is a Claim the Practice mailed itself: the payer's box for why
// it was late, the day that delay ended and the day it was mailed.
type MailingRequest struct {
	DelayReason  string `json:"delayReason"`
	DelayEndedOn string `json:"delayEndedOn"`
	MailedOn     string `json:"mailedOn"`
	// ReviewCause is as on SendRequest.
	ReviewCause string `json:"reviewCause,omitempty"`
}

const withdrawnNumber = `
SELECT w.payer_claim_number FROM claim_versions w
  JOIN claim_lines wl ON wl.version_id = w.id
  JOIN claim_lines l ON l.visit_id = wl.visit_id
 WHERE l.version_id = $1 AND w.claim_id <> $2 AND w.frequency_code = '` + FrequencyVoid + `' AND w.status = 'frozen' AND w.payer_claim_number IS NOT NULL
 ORDER BY w.frozen_at DESC LIMIT 1`

// addPaper fills in what a mailed Claim needs where one of the reasons goes on
// paper.
func (l *Late) addPaper(ctx context.Context, tx *sql.Tx, rules payerrates.LateClaims, in statusInput) error {
	if !slices.ContainsFunc(l.Reasons, func(r LateReason) bool { return r.OnPaper }) {
		// coverage:ignore reason: only New York states delay reasons, and some of them always go on paper
		return nil
	}
	p := rules.Paper
	l.Paper = &LatePaper{Form: p.Form, OrderFrom: p.OrderFrom, Cover: p.Cover, CoverURL: p.CoverURL, AccountField: p.AccountField, MailTo: p.MailTo}
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(payer_claim_number, '') FROM claim_versions WHERE id = $1`, in.versionID).
		Scan(&l.Paper.CorrectsNumber); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	var withdrawn string
	if err := tx.QueryRowContext(ctx, withdrawnNumber, in.versionID, in.claimID).Scan(&withdrawn); err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for i := range l.Reasons {
		if l.Reasons[i].NumberLabel != "" {
			l.Reasons[i].Number = withdrawn
		}
	}
	return nil
}

func loadMailing(ctx context.Context, tx *sql.Tx, versionID string, lines []Line) (Submission, bool, error) {
	s := Submission{Status: SubmissionSent}
	var practiceID, code, cause, endedOn string
	var isCorrection bool
	err := tx.QueryRowContext(ctx,
		`SELECT f.practice_id, f.mailed_on::text, f.recorded_at, COALESCE(s.name, $2), f.delay_reason, v.frequency_code = $3, COALESCE(f.review_cause, ''), f.delay_ended_on::text
		   FROM claim_paper_filings f
		   JOIN claim_versions v ON v.id = f.version_id
		   LEFT JOIN staff s ON s.id = f.recorded_by AND s.deleted_at IS NULL
		  WHERE f.version_id = $1`, versionID, activity.DepartedStaffName, FrequencyCorrection).
		Scan(&practiceID, &s.MailedOn, &s.RequestedAt, &s.RequestedBy, &code, &isCorrection, &cause, &endedOn)
	if errors.Is(err, sql.ErrNoRows) {
		return s, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, false, wrap(err)
	}
	recorded, err := practicetimezone.On(ctx, tx, practiceID, s.RequestedAt)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return s, false, wrap(err)
	}
	s.RecordedOn = string(recorded)
	if len(lines) > 0 {
		payer, _ := payerrates.Must().Payer(lines[0].PayerID)
		reason, _ := payer.LateClaims.OnPaper(code, isCorrection)
		s.DelayReason = reason.Label
		s.nameCause(payer, cause, endedOn)
	}
	return s, true, nil
}

// stopsMailing is whether a Problem holds back a Claim on paper too. The
// clearinghouse enrollments do not, and nor does a coverage check nobody made:
// the Claim has been mailed.
func stopsMailing(p Problem) bool {
	return p.Code != CodePayerNotConfirmed && p.Code != CodeEnrollmentNotLive && p.Code != CodeRemittanceNotLive
}

// RecordMailingHandler records that the Practice mailed a late Claim to its
// payer, for a delay reason the payer takes only on paper (#4040). It sends
// nothing. The version is frozen as mailed, with who recorded it and when, and
// the payer's answer finds it by the number written on the form. A repeat
// changes nothing.
func RecordMailingHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var req MailingRequest
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		view, ok := lockedView(ctx, w, c)
		if !ok || !agreementHolds(ctx, w, c) {
			return
		}
		if view.Submission != nil && view.Submission.MailedOn != "" {
			writeView(w, r, c)
			return
		}
		if view.Late == nil {
			refuse(w, MsgNoMailingToRecord)
			return
		}
		if at := slices.IndexFunc(view.Problems, stopsMailing); at >= 0 {
			refuse(w, MsgCannotSend+": "+view.Problems[at].Text)
			return
		}
		if !statementHolds(ctx, w, c, view, true) || !visitsOver(ctx, w, c, view) {
			return
		}
		today, err := superbill.PracticeToday(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		given, field, message := view.Late.mailed(req, today)
		if message != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
			return
		}
		if view.Status == StatusDraft {
			if err := freeze(ctx, c, view); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return
			}
		}
		if err := keepMailing(ctx, c, view, *given, req.MailedOn); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}

// mailed checks what was recorded about a mailed Claim. It returns the field at
// fault and the message, both empty when it holds.
func (l *Late) mailed(req MailingRequest, today string) (given *delay, field, message string) {
	chosen, wrong := l.chosen(req.DelayReason)
	if wrong == "" && !chosen.OnPaper {
		wrong = MsgReasonNotPaper
	}
	switch {
	case wrong != "":
		return nil, fieldDelayReason, wrong
	case !isDay(req.MailedOn):
		return nil, fieldMailedOn, MsgMailedOnNeeded
	case req.MailedOn > today:
		return nil, fieldMailedOn, MsgMailedOnFuture
	}
	given, field, message = l.holds(chosen, delay{endedOn: req.DelayEndedOn, cause: req.ReviewCause}, req.MailedOn, today)
	if message == "" && req.MailedOn < given.endedOn {
		return nil, fieldMailedOn, MsgMailedOnEarly
	}
	return given, field, message
}

func keepMailing(ctx context.Context, c staffauth.Call, view View, given delay, mailedOn string) error {
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at, review_cause)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''))`,
		c.PracticeID, view.ClaimID, view.VersionID, given.code, given.endedOn, mailedOn, c.StaffID, clock.Now(ctx), given.cause); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	if err := recordCause(ctx, c, view, given); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	return recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimMailed,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffVersion: view.Version, diffFrequency: view.FrequencyCode,
			fieldDelayReason: given.code, fieldDelayEndedOn: given.endedOn, fieldMailedOn: mailedOn})
}
