package client

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/supportperson"
)

// MsgPortalAccessWouldEnd is what a Staff member is asked to confirm before
// a save that turns a Client's record into somebody else's (#4318).
const MsgPortalAccessWouldEnd = "The name and email no longer match the ones used to join the portal. Saving ends that access, and the access of anyone it was shared with. You can send a new invite afterwards."

// reasonNameAndEmail is the Activity entry's "why".
const reasonNameAndEmail = "name_and_email_changed"
const detailReason = "reason"

// portalAccessEnding reads what writing rec onto clientIDs would end, and
// refuses unless the caller has already confirmed it.
func portalAccessEnding(w http.ResponseWriter, r *http.Request, tx *sql.Tx, clientIDs []string, rec Record, confirmed bool) (portalinvite.Substituted, bool) {
	sub, err := portalinvite.SubstitutedAccess(r.Context(), tx, clientIDs, rec.GivenName, rec.FamilyName, rec.Email)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return sub, false
	}
	if len(sub.Logins) > 0 && !confirmed {
		apierr.Write(w, http.StatusConflict, apierr.CodePortalAccessWouldEnd, MsgPortalAccessWouldEnd, nil)
		return sub, false
	}
	return sub, true
}

// finishPortalAccessEnd follows the write that unlinked sub: it ends the
// logins' sessions, deletes a login that reaches nothing now, ends the
// Support People they let in, and records who did it and why.
func finishPortalAccessEnd(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID, staffID string, sub portalinvite.Substituted) bool {
	if err := endPortalAccess(r.Context(), tx, practiceID, staffID, sub); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

func endPortalAccess(ctx context.Context, tx *sql.Tx, practiceID, staffID string, sub portalinvite.Substituted) error {
	if len(sub.Logins) == 0 {
		return nil
	}
	for _, login := range sub.Logins {
		if _, err := tx.ExecContext(ctx, `SELECT release_unreached_portal_account($1)`, login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("client: release portal account: %w", err)
		}
		if err := authn.EndAllSessions(ctx, tx, login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("client: end portal sessions: %w", err)
		}
	}
	removed, err := supportperson.EndForSubstitution(ctx, tx, sub.EngagementIDs, clock.Now(ctx).UTC())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: end support people: %w", err)
	}
	for _, engagementID := range removed {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(staffID), activity.ActionSupportPersonRemoved, nil); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("client: record support person removed: %w", err)
		}
	}
	for _, engagementID := range sub.EngagementIDs {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(staffID), activity.ActionPortalAccessEnded, map[string]any{detailReason: reasonNameAndEmail}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("client: record portal access ended: %w", err)
		}
	}
	return nil
}
