package engagementrequest

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"
	"reflect"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// errNotPending separates "no such Request here" from "that Request has
// already been decided", the same 404-vs-409 split offer.errEngagementCompleted
// draws.
var errNotPending = errors.New("engagementrequest: request is not pending")

var (
	errEmailNotVerified = errors.New("engagementrequest: approver's email address is not verified")
	errEmailUnchecked   = errors.New("engagementrequest: could not read the approver's account")
)

const (
	msgEmailNotVerified  = "Verify your email address to add care."
	msgEmailUnchecked    = "We couldn't check your email address. Try again."
	msgCreditDisputeOpen = "Adding care is paused while a Credit purchase is disputed. Write to hello@doula.cloud." //nolint:gosec // G101 reads "Credit" as a credential; this is a sentence on screen
)

// ApproveResponse reports the Engagement approval created, alongside the
// second-live-Engagement warning ADR-0017 shows at both request time and
// approval time.
type ApproveResponse struct {
	RequestID    string `json:"requestId"`
	EngagementID string `json:"engagementId"`
	State        State  `json:"state"`
	Warning      string `json:"warning,omitempty"`
}

// liveEngagementWarning is the fixed copy ADR-0017's second-live-Engagement
// warning carries at both seats it appears in.
const liveEngagementWarning = "This Client is already in care"

// ApproveHandler approves a pending Engagement Request: it is the only
// path in the codebase that creates an engagements row (approve, below),
// and it spends a Credit doing it. Owner or Admin only. Must be mounted
// behind staffauth.Middleware. db is needed only for the
// ErrNoCreditsRemaining path, which must queue the out-of-Credits
// Notification on a connection that survives this request's own
// rollback (mirrors the pre-#397 engagement.CreateHandler this replaces).
//
// Owner and Admin is declared at the mount, not checked here (#1016,
// following #970's and #990's own move): the handler no longer calls
// staffauth.RequireOwnerOrAdmin, because a Doula is refused by the gate
// before this runs. Widening or narrowing this route means editing its
// role list in mount.go.
//
// The role is read once more under the Practice's lock (staffauth.LockRoster),
// so somebody who deleted their login or lost the role a moment before gets the
// gate's own 403 and the Request stays pending (#4413). An approval that came
// first stands, and the deletion then ends the Attachments it made.
func ApproveHandler(db *sql.DB, accounts authn.AccountManager, enq tasknudge.Enqueuer) apierr.Endpoint[ApproveResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ApproveResponse], r *http.Request, c staffauth.Call) {
		tx, practiceID, approverStaffID, requestID := c.Tx, c.PracticeID, c.StaffID, c.ID("requestId")
		if _, ok := staffauth.LockRoster(w, r, c); !ok {
			return
		}

		engagementID, warning, err := approve(r.Context(), tx, accounts, practiceID, requestID, approverStaffID)
		if err != nil {
			writeApproveErr(w, r, db, enq, tx, practiceID, err)
			return
		}

		resp := ApproveResponse{RequestID: requestID, EngagementID: engagementID, State: stateApproved}
		if warning {
			resp.Warning = liveEngagementWarning
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.PathID("request", "requestId")).Also(reflect.TypeFor[SameBirthResponse]())
}

// writeApproveErr turns approve's error into the right response, queuing
// the out-of-Credits Notification and rolling the request's transaction
// back first when the balance was empty -- the one handler in this
// package that must roll back explicitly before responding, because
// Middleware's own deferred Commit would otherwise still persist the
// Engagement row approve() already inserted before ConsumeCredit failed.
func writeApproveErr(w http.ResponseWriter, r *http.Request, db *sql.DB, enq tasknudge.Enqueuer, tx *sql.Tx, practiceID string, err error) {
	var refusal doulaNotAttachableError
	var notLive clientstanding.RefusalError
	var same sameBirthError
	switch {
	case errors.As(err, &same):
		// Nothing is written yet, so the Request stays pending, to be
		// refused or withdrawn.
		writeSameBirth(w, same)
	case errors.Is(err, sql.ErrNoRows):
		apierr.WriteError(w, "This request can't be found", http.StatusNotFound)
	case errors.Is(err, errNotPending):
		apierr.WriteError(w, "This request has already been answered", http.StatusConflict)
	case errors.As(err, &notLive):
		// approve refuses before it writes, so the Request stays pending
		// and can still be refused or withdrawn.
		apierr.WriteError(w, notLive.Message, http.StatusConflict)
	case errors.As(err, &refusal):
		// The Doula the Request names can no longer be attached (#1596).
		// The reason names no control, because the approver amends nothing
		// (ADR-0017), so it is the summary's own sentence and carries no
		// Details. approve checks this before it writes, so on
		// ApproveHandler's path the Request is untouched and stays
		// pending. The rollback is for the collapsed path, where the
		// pending row was inserted in this same transaction: a refusal
		// there leaves nothing behind, the rule collapse states for an
		// empty balance.
		_ = tx.Rollback()
		apierr.WriteError(w, refusal.Error(), http.StatusConflict)
	case errors.Is(err, errEmailNotVerified):
		_ = tx.Rollback()
		apierr.Write(w, http.StatusConflict, apierr.CodeEmailNotVerified, msgEmailNotVerified, nil)
	case errors.Is(err, errEmailUnchecked):
		_ = tx.Rollback()
		log.Printf("engagementrequest: %v", err)
		apierr.WriteError(w, msgEmailUnchecked, http.StatusServiceUnavailable)
	case errors.Is(err, billing.ErrDisputeOpen):
		_ = tx.Rollback()
		apierr.Write(w, http.StatusConflict, apierr.CodeCreditDisputeOpen, msgCreditDisputeOpen, nil)
	case errors.Is(err, billing.ErrNoCreditsRemaining):
		// Read while the request tx (and its app.current_practice_id) is
		// still live -- credit_ledger is practice-tier RLS, and this is
		// the last point in the request that tx is usable for it.
		shouldNotify, notifyCheckErr := billing.ShouldQueueOutOfCreditsNotification(r.Context(), tx, practiceID)
		_ = tx.Rollback()
		if notifyCheckErr != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if shouldNotify {
			if err := billing.QueueOutOfCreditsNotification(r.Context(), db, practiceID, enq); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		apierr.WriteError(w, "This Practice has no Credits left. An Owner or Admin can buy more.", http.StatusPaymentRequired)
	default:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	}
}

// approve, whose caller holds staffauth.LockRoster, locks requestID FOR UPDATE, confirms it is pending, creates the
// Engagement with the Request's own kind and due date exactly as asked
// (ADR-0017: "the approver approves or refuses exactly what was
// described"), spends a Credit tagged to the new Engagement, and stamps
// the Request approved. Shared by ApproveHandler and RequestHandler's
// solo-Practice collapsed path -- one rule, not a special case for a
// Practice of one. warning reports ADR-0017's second-live-Engagement
// signal, read before the new Engagement exists so it reflects only
// what the Client already held.
//
// Where the Request names a Doula, the same transaction attaches her
// (attachment.Grant, #1596); where it says "No Doula yet", no Attachment
// is written and the Engagement exists with nobody on it.
//
// A Practice with an open dispute of a Credit purchase starts nothing
// (billing.RequireNoOpenDispute).
//
// A Practice that has never started an Engagement also needs the
// approver's address verified (requireVerifiedForFirstEngagement).
//
// Returns sql.ErrNoRows when requestID does not exist at this Practice,
// errNotPending when it exists but is no longer pending,
// clientstanding.RefusalError when the Client record is no longer live,
// sameBirthError when the Client has care for this birth already, and
// doulaNotAttachableError when the Doula it names can no longer be
// attached (nothing has been written at either point), and
// billing.ErrNoCreditsRemaining unchanged when the Practice's balance is
// empty -- callers branch on all of these, and on errEmailNotVerified,
// errEmailUnchecked and billing.ErrDisputeOpen.
func approve(ctx context.Context, tx *sql.Tx, accounts authn.AccountManager, practiceID, requestID, approverStaffID string) (engagementID string, warning bool, err error) {
	var clientID, kind string
	var state State
	var differentBirth bool
	var dueDate, doula sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT client_id, kind::text, due_date::text, state::text, doula_staff_id, different_birth
		   FROM engagement_requests WHERE id = $1 FOR UPDATE`,
		requestID,
	).Scan(&clientID, &kind, &dueDate, &state, &doula, &differentBirth)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, err //nolint:wrapcheck // sql.ErrNoRows is the sentinel callers errors.Is against, per this func's own doc comment
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, fmt.Errorf("engagementrequest: lock request: %w", err)
	}
	if state != statePending {
		return "", false, errNotPending
	}
	// Asked here and not only at the ask: erasure leaves a pending
	// Request pending (it touches no engagement_requests row), so without
	// this an Engagement -- and a spent Credit -- could be made for a
	// Client whose details are already gone.
	if err := clientstanding.ActApproveRequest.RequireErr(ctx, tx, clientID); err != nil {
		return "", false, err //nolint:wrapcheck // clientstanding.RefusalError is what writeApproveErr errors.As against
	}
	// Asked again here: care for this birth can have started since the ask.
	if !differentBirth {
		if err := refuseSameBirth(ctx, tx, practiceID, clientID, dueDate); err != nil {
			return "", false, err
		}
	}
	// Asked again here, and before any write: days can pass between the
	// ask and the decision, and the named Doula's Membership can end or
	// her Employment type can change in them (ADR-0017's amendment).
	if doula.Valid {
		if err := requireStillAttachable(ctx, tx, practiceID, doula.String); err != nil {
			return "", false, err
		}
	}

	if err := requireVerifiedForFirstEngagement(ctx, tx, accounts, practiceID, approverStaffID); err != nil {
		return "", false, err
	}

	if err := billing.RequireNoOpenDispute(ctx, tx, practiceID); err != nil {
		return "", false, err //nolint:wrapcheck // billing.ErrDisputeOpen is what writeApproveErr errors.Is against
	}

	warning, err = hasLiveEngagement(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, err
	}

	if err := tx.QueryRowContext(ctx,
		`INSERT INTO engagements (client_id, practice_id, kind, due_date)
		 VALUES ($1, $2, $3::engagement_kind, $4) RETURNING id`,
		clientID, practiceID, kind, dueDate,
	).Scan(&engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", warning, fmt.Errorf("engagementrequest: insert engagement: %w", err)
	}
	if err := recordEngagementCreated(ctx, tx, practiceID, engagementID, kind, approverStaffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", warning, err
	}
	if doula.Valid {
		// attached_by is the approver, because approval is the act that
		// decides she is on it; the Request already records who asked.
		if err := attachment.Grant(ctx, tx, practiceID, engagementID, doula.String, approverStaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", warning, fmt.Errorf("engagementrequest: attach named doula: %w", err)
		}
	}

	if err := billing.ConsumeCredit(ctx, tx, practiceID, engagementID); err != nil {
		return "", warning, err //nolint:wrapcheck // billing.ErrNoCreditsRemaining is the sentinel callers errors.Is against, per this func's own doc comment
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE engagement_requests
		    SET state = 'approved', decided_by = $1, decided_at = now(), engagement_id = $2
		  WHERE id = $3`,
		approverStaffID, engagementID, requestID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", warning, fmt.Errorf("engagementrequest: stamp approval: %w", err)
	}

	return engagementID, warning, nil
}

// requireVerifiedForFirstEngagement refuses the Practice's first Engagement
// while the approver's address is not verified (#4319). Identity Platform
// is asked, not the request or the session's token, and only while the
// Practice has never started one, so its outage stops no other approval.
func requireVerifiedForFirstEngagement(ctx context.Context, tx *sql.Tx, accounts authn.AccountManager, practiceID, approverStaffID string) error {
	var started bool
	var uid string
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM engagements WHERE practice_id = $1), identity_uid
		   FROM staff WHERE id = $2`,
		practiceID, approverStaffID,
	).Scan(&started, &uid); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagementrequest: read first engagement: %w", err)
	}
	if started {
		return nil
	}
	account, err := accounts.GetAccount(ctx, uid)
	if err != nil {
		return fmt.Errorf("%w: %w", errEmailUnchecked, err)
	}
	if !account.EmailVerified {
		return errEmailNotVerified
	}
	return nil
}

// recordEngagementCreated writes #476's activity row for the one path
// that creates an Engagement -- ADR-0022's ledger, subject_kind
// 'engagement' (activity.SubjectEngagement), subject_id the Engagement's
// own new id.
func recordEngagementCreated(ctx context.Context, tx *sql.Tx, practiceID, engagementID, kind, approverStaffID string) error {
	diff, err := json.Marshal(map[string]string{fieldKind: kind})
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("engagementrequest: marshal engagement created diff: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(approverStaffID), activity.ActionEngagementCreated, diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagementrequest: record engagement created: %w", err)
	}
	return nil
}
