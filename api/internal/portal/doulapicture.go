package portal

import (
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/staffauth"
)

// DoulaPictureHandler serves the picture of a Doula the signed-in Client's
// Visits name (#3671). The address carries the picture's version, an opaque
// id and never a staff id, and the version is judged against the same
// condition that names the Doula in listPortalVisits: a Visit on her own
// Engagement, scheduled, and not one whose Doula has been taken off the work.
// A version that is not a picture of someone her Visits name answers 404, the
// same as one that is gone. Must be mounted behind clientauth.Middleware.
func DoulaPictureHandler(store objectstore.ObjectStore) http.Handler {
	return clientauth.Handler(func(w http.ResponseWriter, r *http.Request, c clientauth.Call) {
		version := c.ID("version")
		var staffID string
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT s.id::text
			   FROM staff s
			  WHERE s.picture_version = $1
			    AND EXISTS (
			        SELECT 1 FROM visits v
			         WHERE v.engagement_id = $2 AND v.staff_id = s.id AND v.scheduled_at IS NOT NULL
			           AND NOT (v.scheduled_at > $3 AND client_portal_holder_left_engagement(v.engagement_id, v.staff_id)))`,
			version, c.EngagementID, clock.Now(r.Context()),
		).Scan(&staffID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "Picture not found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		staffauth.ServePicture(w, r, store, staffID, version)
	}, clientauth.PathID("picture", "version"))
}
