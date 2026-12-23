package offer

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// WithdrawHandler takes an Offer back. This is the Practice's half of
// #229's answer to a changed fact: an Offer is a copy and is never
// refreshed after it is sent, so a fee or a due date that moved means
// withdraw and re-offer, which records both events instead of quietly
// rewriting the first one. Owner or Admin only; must be mounted behind
// staffauth.Middleware.
//
// Owner and Admin is declared at the mount, not checked here (#1016,
// following #970's and #990's own move): the handler no longer calls
// staffauth.RequireOwnerOrAdmin, because a Doula is refused by the gate
// before this runs. Widening or narrowing this route means editing its
// role list in mount.go.
func WithdrawHandler() apierr.Endpoint[DecisionResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DecisionResponse], r *http.Request, c staffauth.Call) {
		tx, practiceID, actorStaffID, offerID := c.Tx, c.PracticeID, c.StaffID, c.ID("offerId")

		if err := recordLapses(r.Context(), tx, byID, offerID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var engagementID string
		err := tx.QueryRowContext(r.Context(),
			TransitionWithdraw.update(`id = $3`, `engagement_id`),
			clock.Now(r.Context()), actorStaffID, offerID,
		).Scan(&engagementID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "no open offer found at this practice", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := activity.RecordOnEngagement(r.Context(), tx, practiceID, engagementID, activity.StaffActor(actorStaffID), activity.ActionOfferWithdrawn, nil, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		apierr.WriteJSON(w, http.StatusOK, DecisionResponse{OfferID: offerID, State: StateWithdrawn})
	}, staffauth.PathID("offer", "offerId"))
}

// withdrawnOnDeparture is what an Offer withdrawn by a departure says beside
// its Activity entry.
type withdrawnOnDeparture struct {
	Reason string `json:"reason"`
}

// reasonLoginDeleted is the one departure that withdraws an Offer. The app
// words it (activityEntry.ts).
const reasonLoginDeleted = "login_deleted"

// WithdrawForDeparture withdraws every Offer still open to staffID at
// practiceID, as staffID, because they are deleting their login (#4290). An
// Offer that had already lapsed is recorded as expired, as everywhere else.
// The caller holds the Membership, which sending and accepting an Offer both
// wait for. The Practice is named in the filter as well as in the context,
// because login deletion reads as a trusted worker and sees every Practice.
//
// An Offer still riding a pending Invitation is left alone: it is to an email
// address, not to this Staff member, and its link still works.
func WithdrawForDeparture(ctx context.Context, tx *sql.Tx, practiceID, staffID string) error {
	const theirs = `staff_id = $3 AND engagement_id IN (SELECT id FROM engagements WHERE practice_id = $4)`
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx, TransitionLapse.update(theirs, ""), now, nil, staffID, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: record lapsed offers on departure: %w", err)
	}
	rows, err := tx.QueryContext(ctx, TransitionWithdraw.update(theirs, `id, engagement_id`), now, staffID, staffID, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: withdraw on departure: %w", err)
	}
	defer func() { _ = rows.Close() }()
	engagementOf := map[string]string{}
	for rows.Next() {
		var offerID, engagementID string
		if err := rows.Scan(&offerID, &engagementID); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("offer: scan offer withdrawn on departure: %w", err)
		}
		engagementOf[offerID] = engagementID
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: withdraw on departure: %w", err)
	}
	for offerID, engagementID := range engagementOf {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(staffID), activity.ActionOfferWithdrawn,
			withdrawnOnDeparture{Reason: reasonLoginDeleted}, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("offer: record offer withdrawn on departure: %w", err)
		}
	}
	return nil
}

// CloseOnCompletion is the Engagement-completes half of the lifecycle
// (TransitionCloseOnCompletion): every Offer still open on engagementID
// goes 'withdrawn', decided_by stays NULL, and decided_by_kind says it
// was the completion. An Offer that had already lapsed is recorded as
// expired first, so it is never withdrawn by a cascade that came after
// it ran out.
//
// That NULL is deliberate and ADR-0008 is explicit about it: there is no
// human actor at the moment it fires, and a build must not invent a
// system staff row to avoid the NULL, because that would misrecord a
// human action that did not happen. The Engagement's own completion, and
// who completed it, is the audit answer -- it is recorded on the
// Engagement, not copied onto every Offer the cascade touched.
//
// Called by the Engagement completion handler, in its transaction.
func CloseOnCompletion(ctx context.Context, tx *sql.Tx, engagementID string) error {
	if err := recordLapses(ctx, tx, byEngagementID, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx,
		TransitionCloseOnCompletion.update(`engagement_id = $3`, ""),
		clock.Now(ctx), nil, engagementID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: close offers on completion: %w", err)
	}
	return nil
}
