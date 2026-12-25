package claim

import (
	"errors"
	"net/http"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/staffauth"
)

// The refusals removing Visits from a Claim gives.
const (
	MsgNothingToRemove      = "No Visit can be removed from this Claim now"
	MsgWithdrawBeforeRemove = "The payer paid this Claim, so withdraw it before you remove a Visit"
)

// Removable is the Visits on this Claim whose day no Payer DoulaCloud can send
// to covers now, so no Claim can carry them (#4101).
type Removable struct {
	Visits []RemovableVisit `json:"visits"`
	// WithdrawFirst is true while a payment stands on the Claim.
	WithdrawFirst bool `json:"withdrawFirst"`
}

// RemovableVisit is one of those Visits with the Payer on its day. PayerKind is
// absent where none covers it.
type RemovableVisit struct {
	ServiceDate string               `json:"serviceDate"`
	PayerKind   engagement.PayerKind `json:"payerKind,omitempty"`
	PayerName   string               `json:"payerName,omitempty"`
}

// RemoveVisitsResponse says whether the Claim is still there to read.
type RemoveVisitsResponse struct {
	ClaimDeleted bool `json:"claimDeleted"`
}

func removable(lines []Line, isPaid bool) *Removable {
	var visits []RemovableVisit
	for _, l := range lines {
		if l.unbillable != nil {
			visits = append(visits, *l.unbillable)
		}
	}
	if visits == nil {
		return nil
	}
	return &Removable{Visits: visits, WithdrawFirst: isPaid}
}

// RemoveVisitsHandler takes the View's Removable Visits off the Claim, which
// frees them for a Superbill. Every version already sent stays on record. A
// first draft left with no Visit is deleted.
func RemoveVisitsHandler() apierr.Endpoint[RemoveVisitsResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[RemoveVisitsResponse], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		view, ok := lockedView(ctx, w, c)
		if !ok {
			return
		}
		switch {
		case view.ClaimStatus.AnswerWaits:
			refuse(w, MsgAnswerWaiting)
			return
		case view.Removable == nil:
			refuse(w, MsgNothingToRemove)
			return
		case view.Removable.WithdrawFirst:
			refuse(w, MsgWithdrawBeforeRemove)
			return
		}
		leaves := slices.DeleteFunc(slices.Clone(view.Lines), func(l Line) bool { return l.unbillable == nil })
		visitIDs := make([]string, len(leaves))
		for i, l := range leaves {
			visitIDs[i] = l.VisitID
		}
		isGone := view.Version == 1 && view.Status == StatusDraft && len(leaves) == len(view.Lines)
		action := activity.ActionClaimVisitsRemoved
		if isGone {
			action = activity.ActionClaimDraftDeleted
		}
		if err := errors.Join(
			takeOff(ctx, c.Tx, view, visitIDs),
			activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), action, map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffLineCount: len(leaves), "visitIds": visitIDs}),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusOK, RemoveVisitsResponse{ClaimDeleted: isGone})
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"))
}
