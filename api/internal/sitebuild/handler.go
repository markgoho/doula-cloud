package sitebuild

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/internalauth"
)

// VerifyHandler is the internal endpoint that probes every published
// page and records whether it resolved.
//
// Two callers, both authenticated by auth rather than a session, and
// deliberately the same behavior for both: the deploy workflow POSTs it
// once as its last step, and Cloud Scheduler calls it on a cadence. The
// cadence is what makes AC5 hold -- a build that fails produces no deploy
// and no callback at all, so only something that runs anyway can notice
// that a page never went live.
//
// A guard with nothing configured refuses every request rather than
// accepting an unauthenticated one.
//
// This package's rebuild outbox used to sit beside it on this same shape.
// It is now one entry in the BFF's outbox list and runs through
// outbox.ProcessHandler like every other, which is why what remains here
// serves one endpoint rather than two.
func VerifyHandler(db *sql.DB, verifier Verifier, auth *internalauth.Guard) apierr.Endpoint[apierr.NoBody] {
	return internalHandler(db, auth, verifier.Verify)
}

// internalHandler is the guarded, one-transaction shape the verify
// endpoint runs on. It always opens the site worker door, which licenses
// 00049's policies on practice_websites -- the probe is the only thing
// left here and it is the only thing that ever needed it.
func internalHandler(db *sql.DB, auth *internalauth.Guard, run func(context.Context, *sql.Tx) error) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		if !auth.Require(w, r) {
			return
		}

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		if _, err := tx.ExecContext(r.Context(),
			`SELECT set_config('app.site_worker_trusted', 'true', true)`); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := run(r.Context(), tx); err != nil {
			// coverage:ignore reason: the verifier's only failure mode is a DB error, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		dbtx.CommitWith(w, tx, http.StatusOK)
	})
}
