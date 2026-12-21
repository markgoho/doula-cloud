package portal

import (
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/portalpicture"
	"doula-cloud/api/internal/staffauth"
)

// DoulaPictureHandler serves the picture of a Doula the signed-in Client's
// Visits name (#3671). The address carries the picture's version, an opaque
// id and never a staff id, and the version is judged by portalpicture's rule,
// the one every read that hands a Client a version uses.
// A version that is not a picture of someone her Visits name answers 404, the
// same as one that is gone. Must be mounted behind clientauth.Middleware.
func DoulaPictureHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		version := c.ID("version")
		var staffID string
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT s.id::text
			   FROM staff s
			  WHERE s.picture_version = $1
			    AND `+portalpicture.ReadableBy("s.id", "$2", "$3"),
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
