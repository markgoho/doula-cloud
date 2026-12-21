package superbill

import (
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

const portalBase = "/api/portal/engagements/{engagementId}/superbills"

// MountPortal registers the Client's two Superbill routes (#3394): the list
// of her Engagement's issued Superbills and the download of one. A draft and
// a voided Superbill never reach her, by the table's own policy and by the
// handlers' status filter.
func MountPortal(g *staffauth.GatedRouter, _ *idempotency.Router, db *sql.DB) {
	g.OpenGet(portalBase, clientauth.PortalPopulation, PortalListHandler().Through(clientauth.Middleware(db)))
	g.OpenGet(portalBase+"/{superbillId}/pdf", clientauth.PortalPopulation, PortalPDFHandler().Through(clientauth.Middleware(db)))
}

// PortalItem is one issued Superbill in the Client's list.
type PortalItem struct {
	SuperbillID string    `json:"superbillId"`
	Reference   string    `json:"reference"`
	IssuedAt    time.Time `json:"issuedAt"`
	TotalCents  int64     `json:"totalCents"`
	LineCount   int       `json:"lineCount"`
}

// PortalList is the Client's issued Superbills, newest first. It is not
// paged, for the reason ListResponse is not: one Engagement's Superbills.
type PortalList struct {
	Items []PortalItem `json:"items"`
	// OutOfDate is derived on every read; see Standing.
	OutOfDate bool `json:"outOfDate"`
}

// PortalListHandler lists the Client's issued Superbills.
func PortalListHandler() apierr.Endpoint[PortalList] {
	return clientauth.HandlerOf(func(w apierr.Reply[PortalList], r *http.Request, c clientauth.Call) {
		standing, ok := standingOrFail(r.Context(), w, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: standingOrFail already wrote the failure response, reached only on a DB failure
			return
		}
		summaries, err := listSummaries(r.Context(), c.Tx,
			summaryScope+` AND s.status = 'issued' GROUP BY s.id ORDER BY s.issued_at DESC, s.id`, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		list := PortalList{Items: []PortalItem{}, OutOfDate: standing.OutOfDate()}
		for _, s := range summaries {
			list.Items = append(list.Items, PortalItem{
				SuperbillID: s.SuperbillID, Reference: *s.Reference, IssuedAt: *s.IssuedAt, TotalCents: s.TotalCents, LineCount: s.LineCount,
			})
		}
		apierr.WriteJSON(w, http.StatusOK, list)
	})
}

// PortalPDFHandler serves one issued Superbill of the Client's own
// Engagement, the same bytes Staff get, and records the download with the
// Client as its actor.
func PortalPDFHandler() apierr.Endpoint[apierr.Blob] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		ctx := r.Context()
		f, err := LoadFrozen(ctx, c.Tx, c.ID("superbillId"))
		if err == nil && f.EngagementID != c.EngagementID {
			err = ErrNotIssued
		}
		if WriteNotRendered(w, err) {
			return
		}
		standing, ok := standingOrFail(ctx, w, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: standingOrFail already wrote the failure response, reached only on a DB failure
			return
		}
		if standing.OutOfDate() {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgOutOfDate, map[string]string{DetailOutOfDate: "out_of_date"})
			return
		}
		var practiceID string
		if err := c.Tx.QueryRowContext(ctx, `SELECT practice_id FROM engagements WHERE id = $1`, c.EngagementID).Scan(&practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := wrap(activity.Record(ctx, c.Tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectEngagement,
			SubjectID:   c.EngagementID,
			Action:      string(activity.ActionSuperbillDownloaded),
			Diff:        activityDiff(f.Reference, f.TotalCents(), len(f.Lines)),
			Actor:       activity.ClientActor(c.ClientID),
		}, activity.ScopedTo(practiceID), activity.About(activity.DiffKeySuperbillID, c.ID("superbillId")))); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		ServePDF(w, f)
	}, clientauth.PathID("superbill", "superbillId"))
}
