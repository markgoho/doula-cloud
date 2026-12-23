package visitlist

import (
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/ratelimit"
)

// PortalItem is one item as the Client reads it. AddedBy names the Staff
// member who added it, and is empty when the Client did.
type PortalItem struct {
	ItemID  string `json:"itemId"`
	Text    string `json:"text"`
	IsYours bool   `json:"isYours"`
	AddedBy string `json:"addedBy,omitempty"`
	IsDone  bool   `json:"isDone"`
}

// PortalList is the Client's list: every open item, and those already done
// for the next Visit. CanAdd is false with no Visit to come and once care has
// ended. HasEnded is care having ended, when an item can only be removed.
type PortalList struct {
	Items    []PortalItem `json:"items"`
	CanAdd   bool         `json:"canAdd"`
	HasEnded bool         `json:"hasEnded"`
}

// ChangeInput is the body of a change: the new words, and the ones they
// replace, so a change made meanwhile elsewhere is not lost.
type ChangeInput struct {
	Text string `json:"text"`
	Was  string `json:"was"`
}

func portalItem(i row) PortalItem {
	p := PortalItem{ItemID: i.id, Text: i.text, IsYours: !i.staffID.Valid, IsDone: i.doneAt != nil}
	if !p.IsYours {
		p.AddedBy = activity.StaffActorDisplayName
		if i.staffName.Valid {
			p.AddedBy = i.staffName.String
		}
	}
	return p
}

func answerPortal(w apierr.Reply[PortalItem], r *http.Request, c clientauth.Call, itemID string, status int) {
	item, found, err := readOne(r.Context(), c.Tx, c.EngagementID, itemID)
	if err != nil || !found {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.JSON(status, portalItem(item))
}

// PortalListHandler is the Client's read of the list on their own Engagement.
func PortalListHandler() apierr.Endpoint[PortalList] {
	return clientauth.HandlerOf(func(w apierr.Reply[PortalList], r *http.Request, c clientauth.Call) {
		s, err := standingOf(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		rows, err := readRows(r.Context(), c.Tx, `(i.done_at IS NULL OR i.done_visit_id = NULLIF($2, '')::uuid)`, c.EngagementID, s.nextVisitID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		list := PortalList{Items: make([]PortalItem, 0, len(rows)), CanAdd: s.nextVisitID != "" && !s.ended, HasEnded: s.ended}
		for _, i := range rows {
			list.Items = append(list.Items, portalItem(i))
		}
		w.JSON(http.StatusOK, list)
	})
}

// PortalAddHandler adds a Client's item. It tells nobody.
func PortalAddHandler() apierr.Endpoint[PortalItem] {
	return clientauth.HandlerOf(func(w apierr.Reply[PortalItem], r *http.Request, c clientauth.Call) {
		if !clientstanding.ActAddToVisitList.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		if !ratelimit.Enforce(w, r, c.Tx, "portal_visit_list", addRules) {
			return
		}
		id, ok := add(w, r, c.Tx, c.EngagementID, nil, activity.ClientActor(c.ClientID))
		if !ok {
			return
		}
		answerPortal(w, r, c, id, http.StatusCreated)
	})
}

// PortalChangeHandler rewrites an open item the Client added.
func PortalChangeHandler() apierr.Endpoint[PortalItem] {
	return clientauth.HandlerOf(func(w apierr.Reply[PortalItem], r *http.Request, c clientauth.Call) {
		if !clientstanding.ActChangeVisitList.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		s, ok := requireOpenCare(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		var in ChangeInput
		if !apierr.DecodeJSON(w, r, &in) {
			return
		}
		text, ok := cleanText(w, in.Text)
		if !ok {
			return
		}
		itemID := c.ID(wildcardItem)
		res, err := c.Tx.ExecContext(r.Context(),
			`UPDATE visit_list_items SET body = $3, changed_at = $4
			  WHERE id = $1 AND engagement_id = $2 AND added_by_staff_id IS NULL AND done_at IS NULL
			    AND body = $5 AND body <> $3`,
			itemID, c.EngagementID, text, clock.Now(r.Context()), in.Was)
		wrote, err := wroteOne(res, err)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if wrote {
			if !record(w, r, c.Tx, s, c.EngagementID, itemID, s.nextVisitID, activity.ActionVisitListItemChanged, activity.ClientActor(c.ClientID)) {
				// coverage:ignore reason: record only reports false on a DB write failure, not exercised by unit tests
				return
			}
		} else if !explainUnwritten(w, r, c, itemID, func(i row) bool { return i.text == text }) {
			return
		}
		answerPortal(w, r, c, itemID, http.StatusOK)
	}, clientauth.PathID("item", wildcardItem))
}

// PortalRemoveHandler takes away an open item the Client added, words and
// all. It is an ending, so it is allowed once care has ended.
func PortalRemoveHandler() apierr.Endpoint[apierr.NoBody] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c clientauth.Call) {
		s, err := standingOf(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		itemID := c.ID(wildcardItem)
		res, err := c.Tx.ExecContext(r.Context(),
			`DELETE FROM visit_list_items
			  WHERE id = $1 AND engagement_id = $2 AND added_by_staff_id IS NULL AND done_at IS NULL`,
			itemID, c.EngagementID)
		wrote, err := wroteOne(res, err)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !wrote {
			explainUnwritten(w, r, c, itemID, func(row) bool { return false })
			return
		}
		if !record(w, r, c.Tx, s, c.EngagementID, itemID, s.nextVisitID, activity.ActionVisitListItemRemoved, activity.ClientActor(c.ClientID)) {
			// coverage:ignore reason: record only reports false on a DB write failure, not exercised by unit tests
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, clientauth.PathID("item", wildcardItem))
}

func wroteOne(res sql.Result, err error) (bool, error) {
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("visitlist: write item: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		// coverage:ignore reason: lib/pq always reports RowsAffected, not exercised by unit tests
		return false, fmt.Errorf("visitlist: count written: %w", err)
	}
	return n == 1, nil
}

// explainUnwritten answers a write that matched nothing with why, or reports
// true, having answered nothing, when isAlready says the item is already as asked.
func explainUnwritten(w http.ResponseWriter, r *http.Request, c clientauth.Call, itemID string, isAlready func(row) bool) bool {
	item, found, err := readOne(r.Context(), c.Tx, c.EngagementID, itemID)
	switch {
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
	case !found:
		refuse(w, http.StatusNotFound, apierr.CodeNotFound, MsgGone)
	case item.staffID.Valid:
		refuse(w, http.StatusForbidden, apierr.CodeForbidden, MsgNotYours)
	case item.doneAt != nil:
		refuse(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgDone)
	case isAlready(item):
		return true
	default:
		refuse(w, http.StatusConflict, apierr.CodeConflict, MsgChanged)
	}
	return false
}
