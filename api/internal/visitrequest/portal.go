package visitrequest

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffnotice"
)

// PortalState is what the Client's screen reads: her waiting request, if any,
// whether she may ask, and the days she may pick from. AskableDays are
// the Practice's today and the 13 after, so the screen never works out a
// day in the browser's own zone (ADR-0036). CanAsk is false while a request
// waits and once care has ended.
type PortalState struct {
	Request     *Request `json:"request,omitzero"`
	CanAsk      bool     `json:"canAsk"`
	AskableDays []string `json:"askableDays"`
}

type portalScope struct {
	practiceID string
	ended      bool
	today      time.Time
}

// scopeOf reads the Engagement's Practice and standing and the Practice's
// day, and widens the transaction to that Practice: a Client-portal
// transaction sets only the Client, and the Staff who are told, and the
// ledger, are the Practice's. Nothing the Client did not already own is read
// back to her.
func scopeOf(ctx context.Context, tx *sql.Tx, engagementID string) (portalScope, error) {
	var s portalScope
	var status string
	if err := tx.QueryRowContext(ctx,
		`SELECT practice_id, status::text FROM engagements WHERE id = $1`, engagementID,
	).Scan(&s.practiceID, &status); err != nil {
		// coverage:ignore reason: clientauth.Middleware already confirmed this Engagement is hers
		return portalScope{}, fmt.Errorf("visitrequest: read engagement: %w", err)
	}
	s.ended = status == "completed"
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, s.practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return portalScope{}, fmt.Errorf("visitrequest: widen to practice: %w", err)
	}
	zone, err := practicetimezone.Load(ctx, tx, s.practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return portalScope{}, fmt.Errorf("visitrequest: practice day: %w", err)
	}
	local := clock.Now(ctx).In(zone)
	s.today = time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	return s, nil
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: every caller reaches it only on a DB failure, which unit tests do not exercise
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

func waitingFor(ctx context.Context, tx *sql.Tx, engagementID string) (req Request, found bool, err error) {
	req, err = scanRequest(tx.QueryRowContext(ctx,
		`SELECT `+columns+` FROM visit_requests r WHERE r.engagement_id = $1 AND r.state = 'waiting'`, engagementID))
	if errors.Is(err, sql.ErrNoRows) {
		return Request{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Request{}, false, fmt.Errorf("visitrequest: read waiting request: %w", err)
	}
	return req, true, nil
}

// answerWith writes the waiting request as it now stands.
func answerWith(ctx context.Context, w apierr.Reply[Request], tx *sql.Tx, engagementID string, status int) {
	req, found, err := waitingFor(ctx, tx, engagementID)
	if err != nil || !found {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	apierr.WriteJSON(w, status, req)
}

// GetHandler is the Client's read of her own request on her own Engagement.
// It answers 200 with no request when none waits, so the screen never
// asks for a record that is not there to find out.
func GetHandler() apierr.Endpoint[PortalState] {
	return clientauth.HandlerOf(func(w apierr.Reply[PortalState], r *http.Request, c clientauth.Call) {
		scope, err := scopeOf(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		req, found, err := waitingFor(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		state := PortalState{CanAsk: !found && !scope.ended, AskableDays: window(scope.today)}
		if found {
			state.Request = &req
		}
		apierr.WriteJSON(w, http.StatusOK, state)
	})
}

// AskHandler records a Client's request and tells the people who read it.
// One request waits per Engagement: asking while one waits is a 409, and a
// Client changes the one she has. Mounted through PortalReplayable.
func AskHandler() apierr.Endpoint[Request] {
	return clientauth.HandlerOf(func(w apierr.Reply[Request], r *http.Request, c clientauth.Call) {
		ctx, tx := r.Context(), c.Tx
		if !clientstanding.ActRequestVisit.RequireForEngagement(w, r, tx, c.EngagementID) {
			return
		}
		if !ratelimit.Enforce(w, r, tx, "portal_visit_request", askRules) {
			return
		}
		scope, fields, ok := readInput(w, r, tx, c.EngagementID)
		if !ok {
			return
		}
		if scope.ended {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgCareEnded, nil)
			return
		}
		days, times := arrays(fields)

		now := clock.Now(ctx)
		var id string
		err := tx.QueryRowContext(ctx,
			`INSERT INTO visit_requests (id, practice_id, engagement_id, days, times_of_day, note, requested_at)
			 VALUES ($1, $2, $3, ARRAY(SELECT jsonb_array_elements_text($4::jsonb))::date[],
			         ARRAY(SELECT jsonb_array_elements_text($5::jsonb)), $6, $7)
			 ON CONFLICT (engagement_id) WHERE state = 'waiting' DO NOTHING
			 RETURNING id`,
			uuid.NewString(), scope.practiceID, c.EngagementID, days, times, fields.note, now,
		).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, MsgAlreadyAsked, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}

		if err := tellStaff(ctx, tx, scope.practiceID, c.EngagementID, id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := record(ctx, tx, scope.practiceID, c.EngagementID, id, activity.ActionVisitRequested, activity.ClientActor(c.ClientID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}

		answerWith(ctx, w, tx, c.EngagementID, http.StatusCreated)
	})
}

// ChangeHandler replaces the days, times and note of the Client's waiting
// request. A request answered since she opened the form is a 409 with its
// own code. It tells nobody.
func ChangeHandler() apierr.Endpoint[Request] {
	return clientauth.HandlerOf(func(w apierr.Reply[Request], r *http.Request, c clientauth.Call) {
		ctx, tx := r.Context(), c.Tx
		if !clientstanding.ActChangeVisitRequest.RequireForEngagement(w, r, tx, c.EngagementID) {
			return
		}
		scope, fields, ok := readInput(w, r, tx, c.EngagementID)
		if !ok {
			return
		}
		days, times := arrays(fields)

		var id string
		err := tx.QueryRowContext(ctx,
			`UPDATE visit_requests
			    SET days = ARRAY(SELECT jsonb_array_elements_text($2::jsonb))::date[],
			        times_of_day = ARRAY(SELECT jsonb_array_elements_text($3::jsonb)),
			        note = $4, changed_at = $5
			  WHERE engagement_id = $1 AND state = 'waiting'
			  RETURNING id`,
			c.EngagementID, days, times, fields.note, clock.Now(ctx),
		).Scan(&id)
		if !recordClientEnd(ctx, w, tx, c, scope.practiceID, id, err, activity.ActionVisitRequestChanged) {
			return
		}
		answerWith(ctx, w, tx, c.EngagementID, http.StatusOK)
	})
}

// CancelHandler withdraws the Client's waiting request. Canceling is an
// ending, so it is allowed on any record the Client can still sign in to.
func CancelHandler() apierr.Endpoint[apierr.NoBody] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c clientauth.Call) {
		ctx, tx := r.Context(), c.Tx
		scope, err := scopeOf(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		var id string
		err = tx.QueryRowContext(ctx,
			`UPDATE visit_requests SET state = 'canceled', ended_at = $2
			  WHERE engagement_id = $1 AND state = 'waiting'
			  RETURNING id`,
			c.EngagementID, clock.Now(ctx),
		).Scan(&id)
		if !recordClientEnd(ctx, w, tx, c, scope.practiceID, id, err, activity.ActionVisitRequestCanceled) {
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

// readInput reads the Practice's day, the body and its validation, and has
// answered the request itself when any of them refuses.
func readInput(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (scope portalScope, fields clean, ok bool) {
	scope, err := scopeOf(r.Context(), tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return scope, fields, false
	}
	var in Input
	if !apierr.DecodeJSON(w, r, &in) {
		return scope, fields, false
	}
	fields, bad := validate(in, scope.today)
	if bad != nil {
		bad.write(w)
		return scope, fields, false
	}
	return scope, fields, true
}

// recordClientEnd finishes a Client's change or cancel of the waiting request:
// none waiting is the 409, and the move is written to the ledger.
func recordClientEnd(ctx context.Context, w http.ResponseWriter, tx *sql.Tx, c clientauth.Call, practiceID, id string, err error, action activity.EngagementAction) bool {
	if errors.Is(err, sql.ErrNoRows) {
		apierr.Write(w, http.StatusConflict, apierr.CodeVisitRequestNotWaiting, MsgClientGone, nil)
		return false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	if err := record(ctx, tx, practiceID, c.EngagementID, id, action, activity.ClientActor(c.ClientID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	return true
}

// arrays are the days and times as JSON arrays. Both hold only what validate
// let through, dates and the three times of day, so nothing in them needs
// escaping.
func arrays(fields clean) (days, times string) {
	return jsonArray(fields.days), jsonArray(fields.times)
}

func jsonArray[S ~string](v []S) string {
	quoted := make([]string, len(v))
	for i, s := range v {
		quoted[i] = `"` + string(s) + `"`
	}
	return "[" + strings.Join(quoted, ",") + "]"
}

// recipients are who is told of a request: the Doulas holding a granted
// Attachment on the Engagement, and where there are none, every Owner and
// Admin of the Practice.
const recipients = `
	WITH on_it AS (
	    SELECT ea.staff_id FROM engagement_attachments ea
	      JOIN practice_memberships pm ON pm.staff_id = ea.staff_id AND pm.practice_id = $2
	     WHERE ea.engagement_id = $1 AND ea.state = 'granted'
	)
	SELECT staff_id::text FROM on_it
	UNION
	SELECT pm.staff_id::text FROM practice_memberships pm
	 WHERE pm.practice_id = $2 AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
	   AND NOT EXISTS (SELECT 1 FROM on_it)`

// recipientIDs are the Staff to tell, read in full before any is queued.
func recipientIDs(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) ([]string, error) {
	rows, err := tx.QueryContext(ctx, recipients, engagementID, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visitrequest: read recipients: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var staffIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visitrequest: scan recipient: %w", err)
		}
		staffIDs = append(staffIDs, id)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visitrequest: read recipients: %w", err)
	}
	return staffIDs, nil
}

// tellStaff queues the Platform Notification to each recipient. A portal
// transaction carries no nudge, so the outbox drain's cadence sends it.
func tellStaff(ctx context.Context, tx *sql.Tx, practiceID, engagementID, requestID string) error {
	staffIDs, err := recipientIDs(ctx, tx, practiceID, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, staffID := range staffIDs {
		if err := staffnotice.Queue(ctx, tx, staffnotice.Notice{
			PracticeID:       practiceID,
			RecipientStaffID: staffID,
			Kind:             staffnotice.KindVisitRequested,
			SubjectID:        requestID,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("visitrequest: queue staff notice: %w", err)
		}
	}
	return nil
}
