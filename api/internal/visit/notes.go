package visit

import (
	"database/sql"
	"net/http"
	"reflect"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/staffauth"
)

// NotesRequest carries a Visit's new notes text. Notes is required and
// non-nil -- unlike ScheduleRequest.ScheduledAt, a nil Notes here has no
// meaning to fall back to (an absent scheduledAt means "leave it
// unscheduled"; an absent notes has no equivalent "leave it unwritten",
// since this route exists only to write it). A caller who wants to clear
// notes back to nothing sends the empty string, not null -- the column
// only ever travels NULL (never written) -> a string (written, possibly
// empty) in one direction; there is no write path back to NULL.
type NotesRequest struct {
	Notes *string `json:"notes"`
	Was
}

// NotesResponse confirms a Visit's notes after the write.
type NotesResponse struct {
	VisitID string `json:"visitId"`
	Notes   string `json:"notes"`
}

// NotesHandler writes a Visit's free-text notes (#251), on the rule
// ADR-0006/ADR-0008's Visits row already states: any Staff member who may
// read a Visit may also write its notes. ScheduleHandler now shares that
// rule (#268); only CreateHandler and ReassignHandler ask anything more,
// and what they ask is about whose name goes on the Visit rather than
// about who is writing (see assignee in roles.go).
//
// The narrowing this rule still needs -- a contractor Doula reaches only
// an Engagement she holds a granted attachment on -- comes from
// staffauth.AttachingWrite (mounted in mount.go with attaching=true), the
// exact seam ADR-0008's write table already reuses for this Engagement.
// Must be mounted behind staffauth.Middleware.
func NotesHandler() apierr.Endpoint[NotesResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[NotesResponse], r *http.Request, c staffauth.Call) {
		tx, engagementID, visitID := c.Tx, c.EngagementID, c.ID("visitId")

		var req NotesRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Notes == nil {
			apierr.WriteError(w, "notes is required", http.StatusBadRequest)
			return
		}

		// The Visit row is locked before it is read, the same shape
		// ScheduleHandler's own locking read uses (#922) and for the same
		// reason: a first write, an edit and a clear all edit the
		// identical column, and under READ COMMITTED a plain SELECT would
		// let two concurrent writers both read the same prior notes, so
		// the second entry could claim a hadNotes that the first write
		// had already changed. SELECT ... FOR UPDATE blocks on a
		// competing writer and then re-reads the row it committed, so
		// hadNotes always reflects the value this write actually
		// overwrote. previous.Valid is this route's own 404 (a missing
		// Visit scans no row at all), so there is no separate
		// RowsAffected check.
		var previous sql.NullString
		if !lockVisit(w, r, tx, `SELECT notes FROM visits WHERE id = $1 AND engagement_id = $2 FOR UPDATE`,
			visitID, engagementID, &previous) {
			return
		}

		current := Values{}
		if previous.Valid {
			current.Notes = &previous.String
		}
		isSaved := *req.Notes == previous.String
		if req.changedSince(r.Context(), w, current, isSaved, sameNotes) {
			return
		}
		if isSaved && devicetime.From(r.Context()) != nil {
			apierr.WriteJSON(w, http.StatusOK, NotesResponse{VisitID: visitID, Notes: *req.Notes})
			return
		}

		if _, err := tx.ExecContext(r.Context(),
			`UPDATE visits SET notes = $1 WHERE id = $2 AND engagement_id = $3`,
			*req.Notes, visitID, engagementID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// The notes text itself never rides the Diff -- GLOSSARY.md's
		// Erasure entry already names a Visit's notes among the hand-typed
		// free text that is not redacted, and plans.PatchInstanceHandler
		// sets the precedent for a staff-only free-text field's own edit
		// action: its Diff carries {"planType": planType}, not the
		// answers. Putting the content here too would give it a second,
		// unsealed home in a table Erasure's own redaction never reaches
		// (ADR-0027) -- worse for a bereavement Visit's notes than for
		// nowhere at all. hadNotes/hasNotes still make a first write, an
		// edit and a clear three distinguishable rows without the text.
		if !recordVisitActivity(w, r, c, engagementID, visitID, activity.ActionVisitNotesEdited, map[string]any{
			"hadNotes": previous.Valid,
			"hasNotes": *req.Notes != "",
		}) {
			// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
			return
		}

		apierr.WriteJSON(w, http.StatusOK, NotesResponse{VisitID: visitID, Notes: *req.Notes})
	}, staffauth.PathID("visit", "visitId"), staffauth.Engagement()).Also(reflect.TypeFor[ChangedResponse]())
}
