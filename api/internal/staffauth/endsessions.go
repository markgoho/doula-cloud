package staffauth

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/sessionnotice"
	"doula-cloud/api/internal/tasknudge"
)

// EndSessionsHandler lets an Owner or an Admin end every session a Staff
// member holds, on every device -- offboarding, or a lost phone. This is
// deliberately not what ordinary sign-out does: sign-out ends only the
// browser making the request, this ends all of them (#154). Must be
// mounted behind staffauth.Middleware, which is what makes the 403 for
// somebody at a different Practice automatic: the caller must already
// hold a membership at :practiceId for the mount's own role check to
// resolve at all. enq is ADR-0013's Cloud Tasks nudge for the
// session-notice outbox row QueueSessionRevoked queues below --
// registered rather than fired directly, same reasoning as
// portalinvite.InviteHandler.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func EndSessionsHandler(enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID
		actorStaffID := c.StaffID
		targetStaffID := c.ID("staffId")

		identityUID, ok := memberToActOn(w, r, c, targetStaffID)
		if !ok {
			return
		}

		if err := endAllSessionsAndNotify(r.Context(), tx, identityUID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// #473: this handler recorded nothing before -- who ended a Staff
		// member's sessions, and when, existed nowhere. Same subject kind
		// as a membership edit or removal, since it is the same
		// relationship the row names.
		if err := activity.Record(r.Context(), tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectMembership,
			SubjectID:   targetStaffID,
			Action:      string(activity.ActionSessionsEnded),
			Diff:        jsontext.Value("{}"),
			Actor:       activity.StaffActor(actorStaffID),
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// The target Staff member should hear that this happened (#345),
		// regardless of who took the action -- there is no Staff
		// self-service "sign out everywhere" built (#618 built the
		// Client population's own, clientauth.EndAllSessionsHandler;
		// Staff's own is simply not built), so today the actor here is
		// always this Owner or Admin, not the target.
		if err := sessionnotice.QueueSessionRevoked(r.Context(), tx, identityUID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.SessionNotice))

		w.WriteHeader(http.StatusNoContent)
	}, PathID("staff", "staffId"), Confirmed()))
}

// memberToActOn resolves the identity of staffID at the caller's Practice
// for an act on the person rather than on the Membership row. It writes the
// 404 for a person with no Membership here and requireRosterAuthority's 403.
// The Membership is held FOR SHARE, so nobody makes the person an Owner
// until the caller's transaction ends.
func memberToActOn(w http.ResponseWriter, r *http.Request, c Call, staffID string) (identityUID string, ok bool) {
	var roles string
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT s.identity_uid, array_to_string(pm.roles, ',') FROM staff s
		 JOIN practice_memberships pm ON pm.staff_id = s.id
		 WHERE pm.practice_id = $1 AND pm.staff_id = $2
		 FOR SHARE OF pm`,
		c.PracticeID, staffID,
	).Scan(&identityUID, &roles)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "no membership found for that staff member at this practice", http.StatusNotFound)
		return "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false
	}
	return identityUID, requireRosterAuthority(w, c.Reader, splitRoles(roles))
}

// endAllSessionsAndNotify ends every session identityUID holds and
// queues #345's session-notice mail -- the part of EndSessionsHandler
// above that #613's password reset also needs (a successful reset ends
// every existing session for the identity, same as the explicit
// "end sessions everywhere"). It deliberately does not record an
// activity row: that requires a PracticeID, and reset runs before any
// Practice is known -- unlike EndSessionsHandler, which is
// initiated at one and does record one.
func endAllSessionsAndNotify(ctx context.Context, tx *sql.Tx, identityUID string) error {
	if err := authn.EndAllSessions(ctx, tx, identityUID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: end all sessions: %w", err)
	}
	if err := sessionnotice.QueueSessionRevoked(ctx, tx, identityUID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: queue session revoked notice: %w", err)
	}
	return nil
}
