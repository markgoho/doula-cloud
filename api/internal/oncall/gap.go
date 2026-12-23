package oncall

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// maxReasonLength is 00114's engagement_coverage_gaps_reason_length.
const maxReasonLength = 500

// The field names a gap refusal is keyed under -- GapRequest's own json
// tags, per docs/api-design.md section 7 rule 4.
const (
	fieldStaffID         = "staffId"
	fieldStartsAt        = "startsAt"
	fieldEndsAt          = "endsAt"
	fieldReason          = "reason"
	fieldCoveringStaffID = "coveringStaffId"
)

// The sentences a gap refusal says, written for the person at the form.
const (
	// The five sentences a gap write meets when the birth has no window
	// to record one in. One per reason DeriveWindow can give, because
	// each is fixed by something different and "add a due date" is wrong
	// advice for four of them -- the same rule the roster follows when
	// it states why a birth has no window rather than guessing a date.
	MsgNoWindowNoDueDate  = "This birth has no on-call window yet, so there is no time to add a time a Doula cannot be reached in. Add a due date first."
	MsgNoWindowPostpartum = "Postpartum care is not on-call work, so there is no on-call window to add a time a Doula cannot be reached in."
	MsgNoWindowCompleted  = "Care has ended on this birth, so there is no on-call window to add a time a Doula cannot be reached in."
	MsgNoWindowNobodyOnIt = "Nobody is on this birth yet, so there is nobody to add a time for."
	MsgNoWindowEnded      = "The baby arrived before on call would have opened, so there is no window to add a time a Doula cannot be reached in."
	MsgNotOnCall          = "Choose a doula who is on this birth."
	// MsgStaffIDNeeded is the gap form's own empty-Doula words (#1916):
	// the form opens with no Doula chosen (ADR-0055), so a send that
	// skips the question is refused here in the same words as the page.
	MsgStaffIDNeeded = "Select the Doula who cannot be reached"
	// The three range refusals are the page's own words too (#1969): the
	// gap form checks an empty From, an empty Until and an Until that is
	// not after From itself, and lists the page's and these in one summary.
	MsgStartsAtRequired = "Enter the From day and time"
	MsgEndsAtRequired   = "Enter the Until day and time"
	MsgEndsBeforeStarts = "The Until time must be after the From time"
	MsgOutsideWindow    = "The time must fall inside this birth's on-call days."
	MsgReasonTooLong    = "Keep the reason to 500 characters or fewer."
	MsgCoverIsTheSame   = "Choose someone other than the doula who cannot be reached."
	MsgOnlyYourOwnGap   = "You can add a time you cannot be reached only for yourself. An Owner or Admin can add one for a colleague."
	MsgGapNotFound      = "This time was not found. It may already have been cleared."
)

// GapRequest is the body of a gap create and a gap edit. An edit is a
// full replace, so both carry every field.
type GapRequest struct {
	StaffID         string     `json:"staffId"`
	StartsAt        *time.Time `json:"startsAt"`
	EndsAt          *time.Time `json:"endsAt"`
	Reason          *string    `json:"reason"`
	CoveringStaffID *string    `json:"coveringStaffId"`
}

// gapWrite is the per-request state every gap write needs, resolved once.
type gapWrite struct {
	tx           *sql.Tx
	practiceID   string
	engagementID string
	actorID      string
	isOwnerAdmin bool
	engagement   engagementOnCall
	clock        practicetimezone.OnCallClock
}

// beginGapWrite resolves the request's state and the Engagement's live
// window, writing the refusal itself when there is none. Reaching the
// Engagement at all is AttachingWrite's refusal at the mount; this only
// adds the on-call facts.
func beginGapWrite(w http.ResponseWriter, r *http.Request, call staffauth.Call) (gapWrite, bool) {
	tx, practiceID, engagementID := call.Tx, call.PracticeID, call.EngagementID

	settings, err := loadPracticeSettings(r.Context(), tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return gapWrite{}, false
	}
	engagements, err := loadEngagements(r.Context(), tx, practiceID, settings, engagementsFilter{engagementID: engagementID})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return gapWrite{}, false
	}
	if len(engagements) == 0 || engagements[0].window == nil {
		var reason NoWindowReason
		if len(engagements) == 0 {
			// The Engagement is not a live birth with anybody granted on
			// it, so loadEngagements never returned it and cannot say
			// which of the three that is. DeriveWindow can, from the two
			// columns that decide it.
			reason = whyNotOnCall(r.Context(), tx, practiceID, engagementID)
		} else {
			reason = engagements[0].reason
		}
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, noWindowRefusal(reason), nil)
		return gapWrite{}, false
	}
	return newGapWrite(call, settings, engagements[0]), true
}

// newGapWrite is the state a gap write on one Engagement needs, from the
// caller and the Engagement's already-derived on-call facts.
func newGapWrite(call staffauth.Call, settings practiceSettings, e engagementOnCall) gapWrite {
	return gapWrite{
		tx:           call.Tx,
		practiceID:   call.PracticeID,
		engagementID: e.id,
		actorID:      call.StaffID,
		isOwnerAdmin: call.Reader.IsOwnerOrAdmin(),
		engagement:   e,
		clock:        settings.clock,
	}
}

// isAttached reports whether staffID holds an open, granted Attachment
// on the Engagement -- the only people a gap may name, so a gap is never
// a back door to attaching someone.
func (c gapWrite) isAttached(staffID string) bool {
	for _, d := range c.engagement.doulas {
		if d.staffID == staffID {
			return true
		}
	}
	return false
}

// refuseNoStaffID writes the field refusal for a request that names no
// Doula, and reports whether it did. It runs before mayWriteFor, so a
// Doula who sent no answer is told what is missing rather than that she
// may record a gap only for herself.
func refuseNoStaffID(w http.ResponseWriter, req GapRequest) bool {
	if req.StaffID != "" {
		return false
	}
	apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "This time could not be saved.",
		map[string]string{fieldStaffID: MsgStaffIDNeeded})
	return true
}

// mayWriteFor is the self-versus-colleague rule visit.resolveAssignee
// draws for a Visit: an Owner or an Admin may record a gap for any
// Doula on the birth, and a Doula only for herself.
func (c gapWrite) mayWriteFor(staffID string) bool {
	return c.isOwnerAdmin || staffID == c.actorID
}

// accept refuses a request that names nobody, or a colleague a Doula may
// not write for, and otherwise returns validate's facts to store.
func (c gapWrite) accept(w http.ResponseWriter, req GapRequest) (gapFacts, bool) {
	if refuseNoStaffID(w, req) {
		return gapFacts{}, false
	}
	if !c.mayWriteFor(req.StaffID) {
		apierr.Write(w, http.StatusForbidden, apierr.CodeForbidden, MsgOnlyYourOwnGap, nil)
		return gapFacts{}, false
	}
	return c.validate(w, req)
}

// validate checks req against the Engagement's window and Attachments,
// returning the facts to store or writing the refusal itself.
func (c gapWrite) validate(w http.ResponseWriter, req GapRequest) (gapFacts, bool) {
	facts, details := c.check(req)
	if len(details) > 0 {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "This time could not be saved.", details)
		return gapFacts{}, false
	}
	return facts, true
}

// check is validate without the writing: the facts to store, or the
// refusal keyed by field.
func (c gapWrite) check(req GapRequest) (gapFacts, map[string]string) {
	details := map[string]string{}
	if !c.isAttached(req.StaffID) {
		details[fieldStaffID] = MsgNotOnCall
	}
	if req.StartsAt == nil {
		details[fieldStartsAt] = MsgStartsAtRequired
	}
	if req.EndsAt == nil {
		details[fieldEndsAt] = MsgEndsAtRequired
	}
	if req.StartsAt != nil && req.EndsAt != nil {
		windowFrom, windowTo := c.engagement.window.Bounds(c.clock)
		switch {
		case !req.EndsAt.After(*req.StartsAt):
			details[fieldEndsAt] = MsgEndsBeforeStarts
		case req.StartsAt.Before(windowFrom) || req.EndsAt.After(windowTo):
			details[fieldStartsAt] = MsgOutsideWindow
		}
	}

	var reason *string
	if req.Reason != nil {
		if trimmed := strings.TrimSpace(*req.Reason); trimmed != "" {
			reason = &trimmed
		}
	}
	if reason != nil && len([]rune(*reason)) > maxReasonLength {
		details[fieldReason] = MsgReasonTooLong
	}

	covering := req.CoveringStaffID
	if covering != nil && *covering == "" {
		covering = nil
	}
	switch {
	case covering == nil:
	case *covering == req.StaffID:
		details[fieldCoveringStaffID] = MsgCoverIsTheSame
	case !c.isAttached(*covering):
		details[fieldCoveringStaffID] = MsgNotOnCall
	}

	if len(details) > 0 {
		return gapFacts{}, details
	}
	return gapFacts{
		StaffID:         req.StaffID,
		StartsAt:        req.StartsAt.UTC(),
		EndsAt:          req.EndsAt.UTC(),
		CoveringStaffID: covering,
		reason:          reason,
	}, nil
}

// whyNotOnCall says why an Engagement loadEngagements did not return has
// no window: it is not a birth, care is not under way, or nobody holds a
// granted Attachment on it. Answered through DeriveWindow rather than
// here, so one function decides it for every caller.
func whyNotOnCall(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) NoWindowReason {
	var kind, status string
	var granted bool
	if err := tx.QueryRowContext(ctx,
		`SELECT e.kind::text, e.status::text,
		        EXISTS (SELECT 1 FROM engagement_attachments ea
		                 WHERE ea.engagement_id = e.id AND ea.state = 'granted')
		   FROM engagements e WHERE e.id = $1 AND e.practice_id = $2`,
		engagementID, practiceID,
	).Scan(&kind, &status, &granted); err != nil {
		// coverage:ignore reason: AttachingWrite already refused an Engagement this Practice cannot reach, so the row is always here
		return NoWindowNoDueDate
	}
	// The grant day itself does not matter to the three reasons this
	// answers; what matters is whether anybody holds one at all.
	var grantedOn *string
	if granted {
		today := string(practicetimezone.DayOf(clock.Now(ctx), time.UTC))
		grantedOn = &today
	}
	_, reason := DeriveWindow(WindowInput{Kind: kind, Status: status, FirstGrantedOn: grantedOn})
	return reason
}

// noWindowRefusal is the sentence a person reads for each reason a birth
// has no window to record a gap in. One per reason, because each is
// fixed by something different.
func noWindowRefusal(reason NoWindowReason) string {
	switch reason {
	case NoWindowPostpartum:
		return MsgNoWindowPostpartum
	case NoWindowCompleted:
		return MsgNoWindowCompleted
	case NoWindowNobodyAttached:
		return MsgNoWindowNobodyOnIt
	case NoWindowEndedBeforeStart:
		return MsgNoWindowEnded
	case NoWindowNoDueDate, NoWindowNoDueDateNoDoula:
		return MsgNoWindowNoDueDate
	default:
		// coverage:ignore reason: DeriveWindow gives no sixth reason, and a window that exists never reaches here -- the fallback exists so a refusal always carries a sentence
		return MsgNoWindowNoDueDate
	}
}
