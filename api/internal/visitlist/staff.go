package visitlist

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// Item is one item as Staff read it, on the Visit it belongs to. AddedBy is
// the Client's name or the Staff member's. AddedByStaffID is empty when the
// Client added it.
type Item struct {
	ItemID         string     `json:"itemId"`
	Text           string     `json:"text"`
	AddedBy        string     `json:"addedBy"`
	AddedByStaffID string     `json:"addedByStaffId,omitempty"`
	AddedAt        time.Time  `json:"addedAt"`
	DoneBy         string     `json:"doneBy,omitempty"`
	DoneAt         *time.Time `json:"doneAt,omitempty"`
}

func staffItem(i row) Item {
	item := Item{ItemID: i.id, Text: i.text, AddedByStaffID: i.staffID.String, AddedAt: i.addedAt, DoneAt: i.doneAt}
	if i.staffID.Valid {
		item.AddedBy = nameOr(i.staffName)
	} else {
		item.AddedBy = personname.Full(i.given, i.preferred.String, i.family.String)
	}
	if i.doneAt != nil {
		item.DoneBy = nameOr(i.doneBy)
	}
	return item
}

func nameOr(name sql.NullString) string {
	if name.Valid {
		return name.String
	}
	return activity.DepartedStaffName
}

// ForVisits is the items marked done for each of visitIDs, by Visit, for the
// Visit list.
func ForVisits(ctx context.Context, tx *sql.Tx, engagementID string, visitIDs []string) (map[string][]Item, error) {
	rows, err := readRows(ctx, tx, `i.done_visit_id = ANY($2::uuid[])`, engagementID, visitIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	byVisit := map[string][]Item{}
	for _, i := range rows {
		byVisit[i.doneVisitID] = append(byVisit[i.doneVisitID], staffItem(i))
	}
	return byVisit, nil
}

// Open is every open item on engagementID, and whether its list takes a new
// one: care has not ended and a Visit is to come.
func Open(ctx context.Context, tx *sql.Tx, engagementID string) (items []Item, takesMore bool, err error) {
	s, err := standingOf(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, false, err
	}
	rows, err := readRows(ctx, tx, `i.done_at IS NULL`, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, false, err
	}
	for _, i := range rows {
		items = append(items, staffItem(i))
	}
	return items, !s.ended && s.nextVisitID != "", nil
}

func answerStaff(w apierr.Reply[Item], r *http.Request, c staffauth.Call, itemID string, status int) {
	item, found, err := readOne(r.Context(), c.Tx, c.EngagementID, itemID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if !found {
		refuse(w, http.StatusNotFound, apierr.CodeNotFound, MsgGone)
		return
	}
	w.JSON(status, staffItem(item))
}

// AddHandler adds a Staff member's item. It tells nobody.
func AddHandler() apierr.Endpoint[Item] {
	return staffauth.HandlerOf(func(w apierr.Reply[Item], r *http.Request, c staffauth.Call) {
		if !clientstanding.ActAddToVisitList.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		id, ok := add(w, r, c.Tx, c.EngagementID, &c.StaffID, activity.StaffActor(c.StaffID))
		if !ok {
			return
		}
		answerStaff(w, r, c, id, http.StatusCreated)
	}, staffauth.Engagement())
}

// ChangeHandler rewrites an open item the calling Staff member added. No role
// reaches a colleague's or the Client's.
func ChangeHandler() apierr.Endpoint[Item] {
	return staffauth.HandlerOf(func(w apierr.Reply[Item], r *http.Request, c staffauth.Call) {
		itemID := c.ID(wildcardItem)
		if change(w, r, c.Tx, c.EngagementID, itemID, theStaffMember(c)) {
			answerStaff(w, r, c, itemID, http.StatusOK)
		}
	}, staffauth.PathID("item", wildcardItem), staffauth.Engagement())
}

// RemoveHandler takes away an open item the calling Staff member added.
func RemoveHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		remove(w, r, c.Tx, c.EngagementID, c.ID(wildcardItem), theStaffMember(c))
	}, staffauth.PathID("item", wildcardItem), staffauth.Engagement())
}

func theStaffMember(c staffauth.Call) author {
	return author{staffID: &c.StaffID, actor: activity.StaffActor(c.StaffID)}
}

// DoneHandler marks an item done for the next Visit or, with none to come,
// for the latest. An item already done is left as it was and answered. Like a
// Visit's notes, it can be written after care has ended.
func DoneHandler() apierr.Endpoint[Item] {
	return staffauth.HandlerOf(func(w apierr.Reply[Item], r *http.Request, c staffauth.Call) {
		itemID := c.ID(wildcardItem)
		s, err := standingOf(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		var visitID string
		err = c.Tx.QueryRowContext(r.Context(),
			`UPDATE visit_list_items SET done_at = $3, done_by_staff_id = $4,
			        done_visit_id = COALESCE(NULLIF($5, '')::uuid,
			            (SELECT v.id FROM visits v WHERE v.engagement_id = $2
			              ORDER BY COALESCE(v.scheduled_at, v.created_at) DESC, v.id DESC LIMIT 1))
			  WHERE id = $1 AND engagement_id = $2 AND done_at IS NULL
			 RETURNING done_visit_id`,
			itemID, c.EngagementID, clock.Now(r.Context()), c.StaffID, s.nextVisitID,
		).Scan(&visitID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err == nil && !record(w, r, c.Tx, s, c.EngagementID, itemID, visitID, activity.ActionVisitListItemDone, activity.StaffActor(c.StaffID)) {
			// coverage:ignore reason: record only reports false on a DB write failure, not exercised by unit tests
			return
		}
		answerStaff(w, r, c, itemID, http.StatusOK)
	}, staffauth.PathID("item", wildcardItem), staffauth.Engagement())
}
