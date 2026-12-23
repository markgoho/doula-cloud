package visitlist

import (
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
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
		itemID := c.ID(wildcardItem)
		if change(w, r, c.Tx, c.EngagementID, itemID, theClient(c)) {
			answerPortal(w, r, c, itemID, http.StatusOK)
		}
	}, clientauth.PathID("item", wildcardItem))
}

// PortalRemoveHandler takes away an open item the Client added.
func PortalRemoveHandler() apierr.Endpoint[apierr.NoBody] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c clientauth.Call) {
		remove(w, r, c.Tx, c.EngagementID, c.ID(wildcardItem), theClient(c))
	}, clientauth.PathID("item", wildcardItem))
}

func theClient(c clientauth.Call) author {
	return author{actor: activity.ClientActor(c.ClientID)}
}
