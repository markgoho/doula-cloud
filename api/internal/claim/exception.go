package claim

import (
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// The refusals of a stated exception.
const (
	MsgNoException     = "This line does not need one, or its Payer names none"
	MsgChooseException = "Choose what happened"
)

// StatedException is the circumstance a person stated for a service given by
// video or phone that the Payer wants in person, with who stated it and when.
type StatedException struct {
	ID           string    `json:"id"`
	Label        string    `json:"label"`
	StatedByName string    `json:"statedByName"`
	StatedAt     time.Time `json:"statedAt"`
}

// ExceptionRequest names one of the line's ExceptionOptions.
type ExceptionRequest struct {
	Exception string `json:"exception"`
}

func checkPlace(res *Result, payer payerrates.Payer, now billed, l *Line) {
	place, _ := payer.PlaceFor(string(now.place))
	if slices.Contains(place.NotFor, string(now.service)) {
		l.ExceptionOptions = place.Unless
		if len(place.Unless) == 0 {
			res.add(CodePlaceNotPaid, place.Because, l.LineID)
			return
		}
		if l.Exception == nil {
			res.add(CodeExceptionNeeded, place.Because, l.LineID)
			return
		}
	}
	if place.Warning != "" && !slices.Contains(res.Warnings, place.Warning) {
		res.Warnings = append(res.Warnings, place.Warning)
	}
}

// StateExceptionHandler records which of the Payer's exceptions applied to a
// line, with who stated it and when. Anyone who may work the Claim can state
// it, so a birth stays billable after its Doula has left.
func StateExceptionHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		var req ExceptionRequest
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		view, line, ok := lockedLine(ctx, w, c)
		if !ok {
			return
		}
		switch {
		case view.Status != StatusDraft || view.FrequencyCode == FrequencyVoid:
			refuse(w, MsgNotADraft)
			return
		case len(line.ExceptionOptions) == 0:
			refuse(w, MsgNoException)
			return
		case !slices.ContainsFunc(line.ExceptionOptions, func(e payerrates.Exception) bool { return e.ID == req.Exception }):
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "exception", MsgChooseException)
			return
		}
		if line.Exception != nil && line.Exception.ID == req.Exception {
			writeView(w, r, c)
			return
		}
		if _, err := c.Tx.ExecContext(ctx,
			`UPDATE claim_lines SET in_person_exception = $1, exception_stated_by = $2, exception_stated_at = $3 WHERE id = $4`,
			req.Exception, c.StaffID, clock.Now(ctx), line.LineID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimExceptionStated,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffLineID: line.LineID, "exception": req.Exception}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"), staffauth.PathID("line", "lineId"))
}
