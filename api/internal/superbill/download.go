package superbill

import (
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// PreviewResponse is what the check-your-answers page reads: the draft, and
// the Client and Practice details the document will carry if issued now.
type PreviewResponse struct {
	Draft    DraftView `json:"draft"`
	Client   Client    `json:"client"`
	Provider Provider  `json:"provider"`
}

// PreviewHandler reads a draft with the details it would freeze today.
func PreviewHandler() apierr.Endpoint[PreviewResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PreviewResponse], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		status, ok := resolveDraft(w, r, c)
		if !ok {
			return
		}
		if status != StatusDraft {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNotADraft, nil)
			return
		}
		var resp PreviewResponse
		var err error
		if resp.Draft, err = loadView(ctx, c.Tx, c.ID("superbillId")); err == nil {
			if resp.Client, err = readClient(ctx, c.Tx, c.EngagementID); err == nil {
				resp.Provider, err = readProvider(ctx, c.Tx, c.PracticeID)
			}
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("superbill", "superbillId"))
}

// PDFHandler serves an issued Superbill's PDF to Staff and records the
// download with the Staff member as its actor. The portal serves the same
// bytes through LoadFrozen and ServePDF.
func PDFHandler() apierr.Endpoint[apierr.Blob] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if _, ok := resolveDraft(w, r, c); !ok {
			return
		}
		f, err := LoadFrozen(ctx, c.Tx, c.ID("superbillId"))
		if WriteNotRendered(w, err) {
			return
		}
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionSuperbillDownloaded, activityDiff(f.Reference, f.TotalCents(), len(f.Lines), extras{}), activity.About(activity.DiffKeySuperbillID, c.ID("superbillId"))); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		ServePDF(w, f)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("superbill", "superbillId"))
}
