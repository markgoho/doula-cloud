// Package cantdo is a Doula saying "I can't do this one" (#4358): the
// request on an Engagement the Doula is on, taking it back, and an Owner or an
// Admin keeping the Doula on. It asks the Practice and moves no Attachment.
// Removing the Doula is engagement.TakeOffDoulaHandler's act, and
// attachmentstate's ending writes answer or close the request in their own
// transaction.
package cantdo

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
)

// MaxReasonRunes is the longest a reason may be, in runes, as a declined
// Offer's is.
const MaxReasonRunes = 500

const (
	msgReasonTooLong  = "Use %d characters or fewer for the reason"
	msgNotOnThisWork  = "Only a Doula on this work can say that."
	msgWorkCompleted  = "This work has completed."
	msgOnlyOwnerAdmin = "You are the only Owner or Admin, so remove yourself from this work instead."
	msgAlreadyAsked   = "You have already said you can't do this one."
	msgNothingToTake  = "There is nothing to take back. It was already answered."
	msgGone           = "That was already answered or taken back."
	msgContractor     = "A contractor cannot be kept on. Remove the Doula, or the Doula can take it back."
	msgOwnRequest     = "You cannot keep yourself on. Take it back instead."
)

const roleDoula = "doula"

const roleSQL = `'owner' = ANY(roles) OR 'admin' = ANY(roles)`

// Request is one open can't-do request. An Owner or an Admin reads every one,
// and a Doula only their own, so Reason reaches nobody else.
type Request struct {
	ID           string  `json:"id"`
	EngagementID string  `json:"engagementId"`
	ClientName   string  `json:"clientName"`
	DueDate      *string `json:"dueDate,omitempty"`
	StaffID      string  `json:"staffId"`
	Name         string  `json:"name"`
	// OpenVisits is how many of the Doula's Visits here have not happened, what
	// removing the Doula leaves behind.
	OpenVisits int       `json:"openVisits"`
	Reason     string    `json:"reason,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
	IsYours    bool      `json:"isYours"`
	// CanKeepOn is true for an Owner or an Admin looking at another person's
	// request, where that person is an employee.
	CanKeepOn bool `json:"canKeepOn"`
}

// State is one Engagement's can't-do requests as the caller may read them.
type State struct {
	// CanAsk says whether the caller may say "I can't do this one" now.
	CanAsk   bool      `json:"canAsk"`
	Requests []Request `json:"requests"`
}

// List is every open request at the Practice.
type List struct {
	Items []Request `json:"items"`
}

type askBody struct {
	Reason string `json:"reason"`
}

// Mount registers the routes. The reads and the Doula's two writes are
// AnyStaff, narrowed in the handlers to the Doula on the work; keeping a Doula
// on is the Owner's or the Admin's.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	const base = "/api/practices/{practiceId}/engagements/{engagementId}/cant-do"
	g.Get("/api/practices/{practiceId}/cant-do-requests", staffauth.OwnerAndAdmin, ListHandler())
	g.Get(base, staffauth.AnyStaff, StateHandler())
	ir.Replayable("POST "+base, false, AskHandler())
	ir.Exempt("DELETE "+base,
		"naturally idempotent (docs/api-design.md rule 4): taking back a request that is not open writes nothing",
		false, TakeBackHandler())
	ir.ReplayableGated("POST "+base+"/{requestId}/keep-on", false, staffauth.OwnerAndAdmin, KeepOnHandler())
}

func reach() staffauth.Option { return staffauth.EngagementReach("This work was not found.") }

// ListHandler answers every open request at the Practice, oldest first.
func ListHandler() apierr.Endpoint[List] {
	return staffauth.HandlerOf(func(w apierr.Reply[List], r *http.Request, c staffauth.Call) {
		items, err := openRequests(r.Context(), c, "")
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, List{Items: items})
	})
}

// StateHandler answers one Engagement's open requests and whether the caller
// may make one.
func StateHandler() apierr.Endpoint[State] {
	return staffauth.HandlerOf(func(w apierr.Reply[State], r *http.Request, c staffauth.Call) {
		writeState(w, r, c, http.StatusOK)
	}, reach())
}

// AskHandler records the caller's "I can't do this one" and tells each other
// Owner and Admin, in one transaction.
func AskHandler() apierr.Endpoint[State] {
	return staffauth.HandlerOf(func(w apierr.Reply[State], r *http.Request, c staffauth.Call) {
		var body askBody
		if !apierr.DecodeJSON(w, r, &body) {
			return
		}
		reason := strings.TrimSpace(body.Reason)
		if utf8.RuneCountInString(reason) > MaxReasonRunes {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "reason",
				fmt.Sprintf(msgReasonTooLong, MaxReasonRunes))
			return
		}

		at, err := lockWork(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		switch {
		case !at.isOn || !c.Reader.Has(roleDoula):
			apierr.WriteError(w, msgNotOnThisWork, http.StatusForbidden)
			return
		case at.isCompleted:
			apierr.WriteError(w, msgWorkCompleted, http.StatusConflict)
			return
		case at.isOnlyOwnerAdmin:
			apierr.WriteError(w, msgOnlyOwnerAdmin, http.StatusForbidden)
			return
		}

		// An erased Client's record takes no new free text about them.
		var requestID string
		err = c.Tx.QueryRowContext(r.Context(),
			`INSERT INTO cant_do_requests (practice_id, engagement_id, staff_id, reason, created_at)
			 SELECT $1, e.id, $3,
			        CASE WHEN COALESCE(cl.standing::text, 'live') = 'live' THEN NULLIF($4, '') END, $5
			   FROM engagements e LEFT JOIN clients cl ON cl.id = e.client_id
			  WHERE e.id = $2
			 RETURNING id`,
			c.PracticeID, c.EngagementID, c.StaffID, reason, clock.Now(r.Context()),
		).Scan(&requestID)
		if pgerr.IsUniqueViolation(err) {
			apierr.WriteError(w, msgAlreadyAsked, http.StatusConflict)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := record(r.Context(), c, activity.ActionDoulaCantDo, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := staffnotice.QueueCantDo(r.Context(), c.Tx, c.PracticeID, requestID, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeState(w, r, c, http.StatusCreated)
	}, reach())
}

// TakeBackHandler closes the caller's own open request.
func TakeBackHandler() apierr.Endpoint[State] {
	return staffauth.HandlerOf(func(w apierr.Reply[State], r *http.Request, c staffauth.Call) {
		res, err := c.Tx.ExecContext(r.Context(),
			`UPDATE cant_do_requests SET status = 'taken_back', decided_by = $2, decided_at = $3
			  WHERE engagement_id = $1 AND staff_id = $2 AND status = 'open'`,
			c.EngagementID, c.StaffID, clock.Now(r.Context()),
		)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		n, err := res.RowsAffected()
		if err != nil {
			// coverage:ignore reason: the pgx driver always reports rows affected
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if n == 0 {
			apierr.WriteError(w, msgNothingToTake, http.StatusConflict)
			return
		}
		if err := record(r.Context(), c, activity.ActionDoulaCantDoTakenBack, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeState(w, r, c, http.StatusOK)
	}, reach())
}

// KeepOnHandler keeps the Doula on and tells the Doula. Only an employee can
// be kept on, read as the answer is given: holding a contractor to work may
// bear on classification, so a contractor's request is never refused here,
// whatever roles the contractor holds.
func KeepOnHandler() apierr.Endpoint[State] {
	return staffauth.HandlerOf(func(w apierr.Reply[State], r *http.Request, c staffauth.Call) {
		var doulaID string
		var isEmployee bool
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT r.staff_id, COALESCE(m.employment_type = 'employee', false)
			   FROM cant_do_requests r
			   LEFT JOIN practice_memberships m ON m.practice_id = r.practice_id AND m.staff_id = r.staff_id
			  WHERE r.id = $1 AND r.engagement_id = $2 AND r.status = 'open'
			    FOR UPDATE OF r`,
			c.ID("requestId"), c.EngagementID,
		).Scan(&doulaID, &isEmployee)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			apierr.WriteError(w, msgGone, http.StatusNotFound)
			return
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		case doulaID == c.StaffID:
			apierr.WriteError(w, msgOwnRequest, http.StatusForbidden)
			return
		case !isEmployee:
			apierr.WriteError(w, msgContractor, http.StatusForbidden)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE cant_do_requests SET status = 'kept_on', decided_by = $2, decided_at = $3 WHERE id = $1`,
			c.ID("requestId"), c.StaffID, clock.Now(r.Context()),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := record(r.Context(), c, activity.ActionDoulaKeptOn, doulaID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := staffnotice.Queue(r.Context(), c.Tx, staffnotice.Notice{
			PracticeID:       c.PracticeID,
			RecipientStaffID: doulaID,
			Kind:             staffnotice.KindCantDoKeptOn,
			SubjectID:        c.ID("requestId"),
			TriggeredBy:      c.StaffID,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeState(w, r, c, http.StatusOK)
	}, staffauth.Engagement(), staffauth.PathID("request", "requestId"))
}

type work struct {
	isOn, isCompleted, isOnlyOwnerAdmin bool
}

// lockWork locks the Engagement, and the caller's granted Attachment where
// there is one, so asking and ending come one after the other.
func lockWork(ctx context.Context, c staffauth.Call) (work, error) {
	var at work
	if err := c.Tx.QueryRowContext(ctx,
		`SELECT status = 'completed' FROM engagements WHERE id = $1 FOR UPDATE`, c.EngagementID,
	).Scan(&at.isCompleted); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return work{}, fmt.Errorf("cantdo: lock engagement: %w", err)
	}
	var attachmentID string
	err := c.Tx.QueryRowContext(ctx,
		`SELECT id FROM engagement_attachments
		  WHERE engagement_id = $1 AND staff_id = $2 AND state = 'granted' FOR UPDATE`,
		c.EngagementID, c.StaffID,
	).Scan(&attachmentID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return work{}, fmt.Errorf("cantdo: lock attachment: %w", err)
	}
	at.isOn = err == nil
	at.isOnlyOwnerAdmin, err = isOnlyOwnerAdmin(ctx, c)
	return at, err
}

func isOnlyOwnerAdmin(ctx context.Context, c staffauth.Call) (bool, error) {
	if !c.Reader.IsOwnerOrAdmin() {
		return false, nil
	}
	var hasOther bool
	if err := c.Tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM practice_memberships
		                 WHERE practice_id = $1 AND staff_id <> $2 AND (`+roleSQL+`))`,
		c.PracticeID, c.StaffID,
	).Scan(&hasOther); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("cantdo: read owners and admins: %w", err)
	}
	return !hasOther, nil
}

// record writes the Engagement's ledger entry: who acted, when, and which
// Doula it is about. It never carries the reason.
func record(ctx context.Context, c staffauth.Call, action activity.EngagementAction, doulaID string) error {
	diff, err := json.Marshal(map[string]string{activity.DiffKeyAttachedStaffID: doulaID})
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("cantdo: marshal diff: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), action, diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("cantdo: record %s: %w", action, err)
	}
	return nil
}

func writeState(w apierr.Reply[State], r *http.Request, c staffauth.Call, status int) {
	state, err := readState(r.Context(), c)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(status, state)
}

func readState(ctx context.Context, c staffauth.Call) (State, error) {
	requests, err := openRequests(ctx, c, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return State{}, err
	}
	state := State{Requests: requests}
	for _, request := range requests {
		if request.IsYours {
			return state, nil
		}
	}
	if !c.Reader.Has(roleDoula) {
		return state, nil
	}
	if err := c.Tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM engagement_attachments ea
		                  JOIN engagements e ON e.id = ea.engagement_id
		                 WHERE ea.engagement_id = $1 AND ea.staff_id = $2 AND ea.state = 'granted'
		                   AND e.status <> 'completed')`,
		c.EngagementID, c.StaffID,
	).Scan(&state.CanAsk); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return State{}, fmt.Errorf("cantdo: read attachment: %w", err)
	}
	if !state.CanAsk {
		return state, nil
	}
	isOnly, err := isOnlyOwnerAdmin(ctx, c)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return State{}, err
	}
	state.CanAsk = !isOnly
	return state, nil
}

// openRequests reads the open requests the caller may read, on one Engagement
// or, with engagementID empty, at the whole Practice.
func openRequests(ctx context.Context, c staffauth.Call, engagementID string) ([]Request, error) {
	seesAll := c.Reader.IsOwnerOrAdmin()
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT r.id, r.engagement_id, cl.given_name, COALESCE(cl.preferred_name, ''), COALESCE(cl.family_name, ''),
		        e.due_date::text, r.staff_id, s.name, COALESCE(r.reason, ''), r.created_at,
		        r.staff_id = $2, $3 AND r.staff_id <> $2 AND COALESCE(m.employment_type = 'employee', false),
		        (SELECT count(*) FROM visits v WHERE v.engagement_id = r.engagement_id AND v.staff_id = r.staff_id
		            AND (v.scheduled_at IS NULL OR v.scheduled_at > $5))
		   FROM cant_do_requests r
		   JOIN engagements e ON e.id = r.engagement_id
		   JOIN clients cl ON cl.id = e.client_id
		   JOIN staff s ON s.id = r.staff_id
		   LEFT JOIN practice_memberships m ON m.practice_id = r.practice_id AND m.staff_id = r.staff_id
		  WHERE r.practice_id = $1 AND r.status = 'open'
		    AND ($3 OR r.staff_id = $2)
		    AND (NULLIF($4, '')::uuid IS NULL OR r.engagement_id = NULLIF($4, '')::uuid)
		  ORDER BY r.created_at, r.id`,
		c.PracticeID, c.StaffID, seesAll, engagementID, clock.Now(ctx),
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("cantdo: list requests: %w", err)
	}
	defer func() { _ = rows.Close() }()

	list := []Request{}
	for rows.Next() {
		var item Request
		var given, preferred, family string
		var due sql.NullString
		if err := rows.Scan(&item.ID, &item.EngagementID, &given, &preferred, &family, &due,
			&item.StaffID, &item.Name, &item.Reason, &item.CreatedAt, &item.IsYours, &item.CanKeepOn, &item.OpenVisits); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("cantdo: scan request: %w", err)
		}
		item.ClientName = personname.Full(given, preferred, family)
		if due.Valid {
			item.DueDate = &due.String
		}
		list = append(list, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("cantdo: iterate requests: %w", err)
	}
	return list, nil
}
