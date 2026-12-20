package requestlink

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/sitebuild"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/website"
)

// GetHandler reports the Practice's request link. Owner and Admin read
// it: an Admin starts work for the Practice and may need the link to
// give a Client, but only an Owner turns it on or off.
func GetHandler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		writeCurrent(w, r, c)
	})
}

// writeCurrent answers with what the Practice's request link now reads as.
// jscpd:ignore-start -- the read-then-answer shape every GET handler in the BFF has
func writeCurrent(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
	resp, err := Read(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, resp)
}

// jscpd:ignore-end

// PutHandler turns the request link on or off, in one transaction with
// the activity row that records who did it.
//
// Owner only, declared at the mount. PUT, not POST: the body is the whole
// answer, so sending the same one again is safe -- it changes nothing,
// writes no second activity row and queues no second rebuild.
//
// Turning it on mints the Practice's slug if she has none (website's own
// retry, so the slug is the same kind of address a hosted page has), puts
// the page at pending until a probe confirms it, and queues a site
// rebuild. Turning it off queues one too: the page goes at the next build.
func PutHandler(nudge tasknudge.Enqueuer) apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		var req Request
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Enabled == nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgEnabledNeeded,
				map[string]string{"enabled": MsgEnabledNeeded})
			return
		}

		changed, err := write(r.Context(), c.Tx, c.PracticeID, c.StaffID, *req.Enabled)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// Queued inside the request transaction, so a switch that rolls
		// back queues no deploy; the nudge is registered and fired only
		// once staffauth.Middleware's commit has succeeded.
		if changed {
			if err := sitebuild.Queue(r.Context(), c.Tx, c.PracticeID); err != nil {
				// coverage:ignore reason: DB insert failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			tasknudge.Register(r.Context(), tasknudge.Fire(nudge, tasknudge.SiteBuild))
		}

		writeCurrent(w, r, c)
	})
}

// write moves the switch and records the move, and reports whether it
// moved at all. The row is locked first so two Owners pressing at once
// record one move each way and not two of the same.
func write(ctx context.Context, tx *sql.Tx, practiceID, staffID string, enabled bool) (bool, error) {
	var current bool
	err := tx.QueryRowContext(ctx,
		`SELECT enabled FROM practice_request_links WHERE practice_id = $1 FOR UPDATE`, practiceID,
	).Scan(&current)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("requestlink: read current: %w", err)
	}
	if current == enabled {
		return false, nil
	}

	if enabled {
		if err := website.EnsureSlug(ctx, tx, practiceID); err != nil {
			// coverage:ignore reason: every failure inside EnsureSlug is a DB error or an exhausted retry, none reachable from a unit test
			return false, fmt.Errorf("requestlink: mint slug: %w", err)
		}
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO practice_request_links (practice_id, enabled, page_state)
		 VALUES ($1, $2, CASE WHEN $2 THEN 'pending'::practice_page_state END)
		 ON CONFLICT (practice_id) DO UPDATE SET
		     enabled = EXCLUDED.enabled,
		     page_state = EXCLUDED.page_state,
		     page_checked_at = NULL,
		     page_check_detail = NULL`,
		practiceID, enabled,
	); err != nil {
		// coverage:ignore reason: DB write failure, not exercised by unit tests
		return false, fmt.Errorf("requestlink: write: %w", err)
	}

	action := activity.ActionRequestLinkTurnedOff
	if enabled {
		action = activity.ActionRequestLinkTurnedOn
	}
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, staffID, string(action), struct{}{}); err != nil {
		// coverage:ignore reason: DB write failure, not exercised by unit tests
		return false, fmt.Errorf("requestlink: record %s: %w", action, err)
	}
	return true, nil
}
