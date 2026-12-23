package visitlist

import (
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
)

// ChangeInput is the body of a change: the new words, and the ones they
// replace, so a change made meanwhile elsewhere is not lost.
type ChangeInput struct {
	Text string `json:"text"`
	Was  string `json:"was"`
}

// author is who is asking to change or remove an item: a Staff member, or the
// Client when staffID is nil. Each reaches only the open items they added.
type author struct {
	staffID *string
	actor   activity.Actor
}

func (a author) added(i row) bool {
	if a.staffID == nil {
		return !i.staffID.Valid
	}
	return i.staffID.String == *a.staffID
}

// change rewrites an open item by added. It has answered the request itself
// when it reports false.
func change(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID, itemID string, by author) bool {
	if !clientstanding.ActChangeVisitList.RequireForEngagement(w, r, tx, engagementID) {
		return false
	}
	s, ok := requireOpenCare(w, r, tx, engagementID)
	if !ok {
		return false
	}
	var in ChangeInput
	if !apierr.DecodeJSON(w, r, &in) {
		return false
	}
	text, ok := cleanText(w, in.Text)
	if !ok {
		return false
	}
	res, err := tx.ExecContext(r.Context(),
		`UPDATE visit_list_items SET body = $4, changed_at = $5
		  WHERE id = $1 AND engagement_id = $2 AND added_by_staff_id IS NOT DISTINCT FROM $3::uuid AND done_at IS NULL
		    AND body = $6 AND body <> $4`,
		itemID, engagementID, by.staffID, text, clock.Now(r.Context()), in.Was)
	wrote, err := wroteOne(res, err)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if !wrote {
		return explainUnwritten(w, r, tx, engagementID, itemID, by, func(i row) bool { return i.text == text })
	}
	return record(w, r, tx, s, engagementID, itemID, s.nextVisitID, activity.ActionVisitListItemChanged, by.actor)
}

// remove takes away an open item by added, words and all, and answers. It is
// an ending, so it is allowed once care has ended.
func remove(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID, itemID string, by author) {
	s, err := standingOf(r.Context(), tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	res, err := tx.ExecContext(r.Context(),
		`DELETE FROM visit_list_items
		  WHERE id = $1 AND engagement_id = $2 AND added_by_staff_id IS NOT DISTINCT FROM $3::uuid AND done_at IS NULL`,
		itemID, engagementID, by.staffID)
	wrote, err := wroteOne(res, err)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if !wrote {
		explainUnwritten(w, r, tx, engagementID, itemID, by, nil)
		return
	}
	if !record(w, r, tx, s, engagementID, itemID, s.nextVisitID, activity.ActionVisitListItemRemoved, by.actor) {
		// coverage:ignore reason: record only reports false on a DB write failure, not exercised by unit tests
		return
	}
	w.WriteHeader(http.StatusNoContent)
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
func explainUnwritten(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID, itemID string, by author, isAlready func(row) bool) bool {
	item, found, err := readOne(r.Context(), tx, engagementID, itemID)
	switch {
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
	case !found:
		refuse(w, http.StatusNotFound, apierr.CodeNotFound, MsgGone)
	case !by.added(item):
		refuse(w, http.StatusForbidden, apierr.CodeForbidden, MsgNotYours)
	case item.doneAt != nil:
		refuse(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgDone)
	case isAlready != nil && isAlready(item):
		return true
	default:
		refuse(w, http.StatusConflict, apierr.CodeConflict, MsgChanged)
	}
	return false
}
