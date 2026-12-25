package claim

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// The refusals moving Visits to the Payer that covers them now gives.
const (
	MsgNotNextPayer  = "That Payer covers no Visit on this Claim that can go to it now"
	MsgWithdrawFirst = "The payer paid this Claim, so withdraw it before you bill another Payer"
)

// NextPayer is a Payer that covers Visits on this Claim now in place of the one
// it was made for, with the dates of those Visits.
type NextPayer struct {
	PayerID      string   `json:"payerId"`
	PayerName    string   `json:"payerName"`
	ServiceDates []string `json:"serviceDates"`
	// WithdrawFirst is true while a payment stands on the Claim: the Visits are
	// free only once the payer has accepted its withdrawal.
	WithdrawFirst bool `json:"withdrawFirst"`
}

// markNextPayers finds the Payer that covers each line's Visit now, on the day
// the Visit bills today, where it is not the line's own, or that DoulaCloud can
// send to none.
func markNextPayers(ctx context.Context, tx *sql.Tx, practiceID string, v View) error {
	f, all, err := factsAndVisits(ctx, tx, practiceID, v.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for i := range v.Lines {
		l := &v.Lines[i]
		if l.holder != v.ClaimID {
			continue
		}
		l.nextDate = l.ServiceDate
		for _, o := range all {
			if now, reason := settle(f, o.row); o.row.id == l.VisitID && reason == "" {
				l.nextDate = now.date
			}
		}
		period, _, err := periodOn(ctx, tx, v.EngagementID, l.nextDate)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		switch payer, ok := billablePayer(payerrates.Must(), period.kind, period.jurisdiction, period.plan); {
		case !ok:
			l.unbillable = &RemovableVisit{ServiceDate: l.nextDate, PayerKind: engagement.PayerKind(period.kind), PayerName: payer.Name}
		case payer.ID != l.PayerID:
			l.next = &payer
		}
	}
	return nil
}

func nextPayers(lines []Line, isPaid bool) []NextPayer {
	var out []NextPayer
	for _, l := range lines {
		if l.next == nil {
			continue
		}
		at := slices.IndexFunc(out, func(n NextPayer) bool { return n.PayerID == l.next.ID })
		if at < 0 {
			at = len(out)
			out = append(out, NextPayer{PayerID: l.next.ID, PayerName: l.next.Name, WithdrawFirst: isPaid})
		}
		if !slices.Contains(out[at].ServiceDates, l.nextDate) {
			out[at].ServiceDates = append(out[at].ServiceDates, l.nextDate)
		}
	}
	return out
}

// wasReturnedUndecided is whether the newest version came back with no payer
// having decided it: the send failed, the clearinghouse's edits refused it, or
// the payer did not accept it.
func wasReturnedUndecided(in statusInput, st Standing, all []decision) bool {
	if in.versionStatus != StatusFrozen || in.submission == nil || len(all) > 0 && all[0].versionID == in.versionID {
		return false
	}
	if in.submission.Status == SubmissionSent {
		return st.State == StateNotAccepted || st.State == StateCannotSend
	}
	return in.submission.Status != SubmissionSending
}

// leaving is whether a Claim's Visits may go to another Payer: isOpen where
// nothing is waiting on this one, isPaid where its payment has to be withdrawn
// first. A payment of zero that may yet be a payment is neither.
type leaving struct{ isOpen, isPaid bool }

func leavingOf(in statusInput, st Standing, all []decision) leaving {
	if in.frequency == FrequencyVoid || st.reach.held || st.reach.closed {
		return leaving{}
	}
	if _, ok := lastPaid(all); ok {
		return leaving{isPaid: in.versionStatus == StatusDraft || st.CanVoid}
	}
	isDecided := len(all) > 0 && all[0].versionID == in.versionID && (all[0].verdict == verdictDenied || all[0].verdict == verdictTakenBack)
	return leaving{isOpen: in.versionStatus == StatusDraft || isDecided || wasReturnedUndecided(in, st, all)}
}

// gone is how many Visits of a sent version have come off its Claim.
func gone(in statusInput) int {
	if in.versionStatus != StatusFrozen || in.frequency == FrequencyVoid {
		return 0
	}
	count := 0
	for _, l := range in.lines {
		if l.holder != in.claimID {
			count++
		}
	}
	return count
}

// afterLeaving is the standing of a Claim some of whose Visits have gone to
// another Payer or were removed. With none left it is closed; a payment that arrives afterwards
// still shows, and can be withdrawn. With some left, a send that never got
// through is filed again as a new version, since the old one names them all.
func afterLeaving(in statusInput, st Standing, all []decision) Standing {
	switch left := gone(in); {
	case left == 0:
		return st
	case left < len(in.lines):
		if st.offers(ActionSendAgain) {
			st.Action = &StatusAction{Code: ActionRefile, Text: "File it again"}
		}
		return st
	}
	st.Action, st.Deadline, st.TriesLeft, st.Review = nil, nil, nil, nil
	if _, isPaid := lastPaid(all); !isPaid {
		st.State, st.Label = StateClosed, "Closed"
	}
	return st
}

// NextPayerRequest names the Payer to bill, one of the View's NextPayers.
type NextPayerRequest struct {
	PayerID string `json:"payerId"`
}

// NextPayerHandler moves the Visits another Payer covers now onto a new draft
// Claim to that Payer. Every version already sent stays on record. The lines
// leave the open draft, which goes when none is left on it.
func NextPayerHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) || !clientstanding.ActDraftClaim.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		var req NextPayerRequest
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		if !lockClaim(ctx, w, c) {
			// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
			return
		}
		if err := lockEngagement(ctx, c.Tx, c.EngagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok {
			return
		}
		if view.ClaimStatus.AnswerWaits {
			refuse(w, MsgAnswerWaiting)
			return
		}
		at := slices.IndexFunc(view.NextPayers, func(n NextPayer) bool { return n.PayerID == req.PayerID })
		if at < 0 {
			refuse(w, MsgNotNextPayer)
			return
		}
		if view.NextPayers[at].WithdrawFirst {
			refuse(w, MsgWithdrawFirst)
			return
		}
		var visitIDs []string
		for _, l := range view.Lines {
			if l.next != nil && l.next.ID == req.PayerID {
				visitIDs = append(visitIDs, l.VisitID)
			}
		}
		lines, ok := draftLines(w, r, c, visitIDs, view.ClaimID)
		if !ok {
			return
		}
		if err := takeOff(ctx, c.Tx, view, visitIDs); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		next, err := draftForNextPayer(ctx, c, view, lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusCreated, next.forReader(ctx))
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Claim", "claimId"))
}

func takeOff(ctx context.Context, tx *sql.Tx, view View, visitIDs []string) error {
	release := `UPDATE claim_visits SET live = false WHERE claim_id = $1 AND visit_id = ANY($2::uuid[])`
	if view.Version == 1 && view.Status == StatusDraft {
		release = `DELETE FROM claim_visits WHERE claim_id = $1 AND visit_id = ANY($2::uuid[])`
	}
	_, released := tx.ExecContext(ctx, release, view.ClaimID, visitIDs)
	if view.Status == StatusFrozen {
		return wrap(released)
	}
	_, lines := tx.ExecContext(ctx, `DELETE FROM claim_lines WHERE version_id = $1 AND visit_id = ANY($2::uuid[])`, view.VersionID, visitIDs)
	_, version := tx.ExecContext(ctx,
		`DELETE FROM claim_versions v WHERE v.id = $1 AND NOT EXISTS (SELECT 1 FROM claim_lines l WHERE l.version_id = v.id)`, view.VersionID)
	_, whole := tx.ExecContext(ctx,
		`DELETE FROM claims c WHERE c.id = $1 AND NOT EXISTS (SELECT 1 FROM claim_versions v WHERE v.claim_id = c.id)`, view.ClaimID)
	return wrap(errors.Join(released, lines, version, whole))
}

func draftForNextPayer(ctx context.Context, c staffauth.Call, from View, lines []Line) (View, error) {
	claimID, err := insertClaim(ctx, c, lines)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return View{}, err
	}
	moved := map[string]any{diffClaimID: from.ClaimID, diffVersionID: from.VersionID, diffLineCount: len(lines), "toClaimId": claimID, diffPayerID: lines[0].PayerID}
	if from.Version == 1 && from.Status == StatusDraft && len(lines) == len(from.Lines) {
		moved[diffClaimID], moved["fromClaimId"] = claimID, from.ClaimID
	}
	if err := errors.Join(
		recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimPayerChanged, moved),
		wrap(activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimDrafted, map[string]any{diffClaimID: claimID, diffLineCount: len(lines)})),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return View{}, err
	}
	return loadView(ctx, c.Tx, c.PracticeID, claimID)
}
