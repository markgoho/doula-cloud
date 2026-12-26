package engagementrequest

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// RequestBody is the body of a new Engagement Request: the Client, the
// kind and due date, an optional note, and who the Doula is -- ADR-0017's
// "the requester describes the work; the approver does not amend it".
//
// DoulaStaffID is the one Doula the asker names (#1596, ADR-0017's
// amendment on #1515): a person attachment.Membership.WhyNotAttachable
// admits, which is an employee Doula or a Doula who holds Owner or Admin
// (#1625). Absent, null or blank is "No Doula yet": the Request names
// nobody and approval attaches nobody.
type RequestBody struct {
	Kind         string  `json:"kind"`
	DueDate      string  `json:"dueDate"`
	Note         string  `json:"note"`
	DoulaStaffID *string `json:"doulaStaffId"`
	// DifferentBirth says this care is for another birth than the one the
	// Client already has care for, so it is its own Engagement and its own
	// Credit (ADR-0090). Without it, such an ask is answered SAME_BIRTH.
	DifferentBirth bool `json:"differentBirth,omitzero"`
}

// RequestResponse reports the Request created. State is "pending" for
// the ordinary path, or "approved" with an EngagementID set when the
// requester already held approval authority herself and ADR-0017's
// solo-Practice collapse fired.
type RequestResponse struct {
	RequestID    string `json:"requestId"`
	State        State  `json:"state"`
	EngagementID string `json:"engagementId,omitempty"`
	Warning      string `json:"warning,omitempty"`
}

// RequestHandler asks for a new Engagement to start. Any Staff member but
// a contractor Doula (ADR-0017: "a contractor originates nothing") --
// enforced here and, independently, by engagement_requests_insert's RLS
// policy (00047). When the requester already holds approval authority
// (an Owner or an Admin), the request and its approval collapse into one
// act: one row, created and decided in the same instant, mailing nobody.
// Must be mounted behind staffauth.Middleware; db, accounts and enq are
// needed only for that collapsed path's approval.
func RequestHandler(db *sql.DB, accounts authn.AccountManager, enq tasknudge.Enqueuer) apierr.Endpoint[RequestResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[RequestResponse], r *http.Request, c staffauth.Call) {
		tx, practiceID, reader, staffID, clientID := c.Tx, c.PracticeID, c.Reader, c.StaffID, c.ID("clientId")
		if isContractorOriginator(reader) {
			apierr.WriteError(w, msgContractorOriginates, http.StatusForbidden)
			return
		}
		if !clientExists(r.Context(), tx, clientID) {
			apierr.WriteError(w, "This Client can't be found", http.StatusNotFound)
			return
		}
		if !clientstanding.ActRequestEngagement.Require(w, r, tx, clientID) {
			return
		}

		var body RequestBody
		if !apierr.DecodeJSON(w, r, &body) {
			return
		}
		kind, dueDate, ok := parseRequestBody(w, body)
		if !ok {
			return
		}
		note := sql.NullString{String: strings.TrimSpace(body.Note), Valid: strings.TrimSpace(body.Note) != ""}
		if !body.DifferentBirth {
			var same sameBirthError
			if err := refuseSameBirth(r.Context(), tx, practiceID, clientID, dueDate); errors.As(err, &same) {
				writeSameBirth(w, same)
				return
			} else if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		doula, ok := requireNameableDoula(w, r, tx, practiceID, staffID, reader, body.DoulaStaffID)
		if !ok {
			return
		}

		if mayApproveDirectly(reader) {
			if _, ok := staffauth.LockRoster(w, r, c); !ok {
				return
			}
		}

		var requestID string
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO engagement_requests (practice_id, client_id, kind, due_date, note, requested_by, doula_staff_id, different_birth)
			 VALUES ($1, $2, $3::engagement_kind, $4, $5, $6, $7, $8) RETURNING id`,
			practiceID, clientID, kind, dueDate, note, staffID, doula, body.DifferentBirth,
		).Scan(&requestID); err != nil {
			if pgerr.IsUniqueViolation(err) {
				// Named on the kind field, the same shape the staff
				// invite's already-a-member 409 takes (#488): the
				// duplicate is per client *and kind*, and kind is the one
				// control on this form she can change to get past it.
				apierr.WriteFieldError(w, http.StatusConflict, apierr.CodeConflict, fieldKind, MsgKindAlreadyRequested)
				return
			}
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if mayApproveDirectly(reader) {
			collapse(w, r, db, accounts, enq, tx, practiceID, requestID, staffID)
			return
		}

		warning, err := hasLiveEngagement(r.Context(), tx, clientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := queueOutbox(r.Context(), tx, practiceID, requestID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.EngagementRequest))

		resp := RequestResponse{RequestID: requestID, State: statePending}
		if warning {
			resp.Warning = liveEngagementWarning
		}
		w.JSON(http.StatusCreated, resp)
	}, staffauth.PathID("Client", "clientId")).Also(reflect.TypeFor[SameBirthResponse]())
}

// collapse finishes the pending row RequestHandler just inserted with an
// immediate approval, ADR-0017's solo-Practice rule: "the row is still
// written, created and decided in the same instant by the same person."
// A collapsed request-and-approval mails nobody -- no outbox row is
// queued on this path. On an empty balance the whole act fails and
// nothing survives, including the request row just inserted: a pending
// Request only the same person could ever approve is not a coherent
// state to leave behind.
func collapse(w apierr.Reply[RequestResponse], r *http.Request, db *sql.DB, accounts authn.AccountManager, enq tasknudge.Enqueuer, tx *sql.Tx, practiceID, requestID, approverStaffID string) {
	engagementID, warning, err := approve(r.Context(), tx, accounts, practiceID, requestID, approverStaffID)
	if err != nil {
		writeApproveErr(w, r, db, enq, tx, practiceID, err)
		return
	}
	resp := RequestResponse{RequestID: requestID, State: stateApproved, EngagementID: engagementID}
	if warning {
		resp.Warning = liveEngagementWarning
	}
	w.JSON(http.StatusCreated, resp)
}

// clientExists reports whether clientID is visible to the caller's
// Practice -- RLS (clients_select, 00042) already scopes the read. It
// asks nothing about the record's standing on purpose: whether a record
// that exists may be asked for work is clientstanding's question, put
// right after this one.
func clientExists(ctx context.Context, tx *sql.Tx, clientID string) bool {
	var exists bool
	// coverage:ignore reason: DB query failure, not exercised by unit tests -- treated as "not found" either way
	_ = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM clients WHERE id = $1)`, clientID).Scan(&exists)
	return exists
}

// fieldKind is the kind json tag, which this package keys both of its
// kind-related Details under and which approve.go's activity diff
// already spells the same way.
const fieldKind = "kind"

// fieldDueDate is the dueDate json tag.
const fieldDueDate = "dueDate"

// The sentences this package puts in APIError.Details (#488), following
// the GOV.UK rules app/src/lib/formErrors.ts is already gated on and
// apierr's TestDetailsWording holds this side to.
const (
	// MsgKindNeeded is the kind field -- a radio group on the request
	// form, so nobody reaches this by typing; it is here for a caller
	// that sent its own body, and it still names the control.
	MsgKindNeeded = "Choose birth or postpartum"
	// MsgDueDateNeeded is the dueDate field on birth care (#1614), in the
	// form's own words. Postpartum care may leave it empty.
	MsgDueDateNeeded = "Enter the due date"
	// MsgDueDateMalformed is the dueDate field when what it holds is no
	// real date, whatever the kind.
	MsgDueDateMalformed = "Enter a due date as a real date, like 2027-04-23"
	// MsgKindAlreadyRequested is the kind field again, on the 409 a
	// second request for the same Client and kind meets. It says what to
	// do, since the other kind is still open to her.
	MsgKindAlreadyRequested = "This Client already has a pending request of this kind. Choose the other kind, or withdraw the open one."
)

// parseRequestBody validates kind and dueDate. A birth has to have a due
// date, because its On-call window is computed from one; postpartum care,
// which is also where care after a loss starts, may have none (ADR-0017's
// amendment on #1614). Writes its own 400 and returns ok=false on failure.
func parseRequestBody(w http.ResponseWriter, body RequestBody) (kind string, dueDate sql.NullString, ok bool) {
	kind = strings.TrimSpace(body.Kind)
	if !validKinds[kind] {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldKind, MsgKindNeeded)
		return "", sql.NullString{}, false
	}
	due := strings.TrimSpace(body.DueDate)
	if due == "" {
		if kind == kindBirth {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldDueDate, MsgDueDateNeeded)
			return "", sql.NullString{}, false
		}
		return kind, sql.NullString{}, true
	}
	if _, err := time.Parse(time.DateOnly, due); err != nil {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldDueDate, MsgDueDateMalformed)
		return "", sql.NullString{}, false
	}
	return kind, sql.NullString{String: due, Valid: true}, true
}
