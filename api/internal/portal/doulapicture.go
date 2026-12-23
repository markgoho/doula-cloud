package portal

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/portalpicture"
	"doula-cloud/api/internal/staffauth"
)

// DoulaPictureHandler serves the picture of a Doula the signed-in Client's
// Visits name (#3671) or who is on her care today (#3932). The address
// carries the picture's version, an opaque id and never a staff id. A version
// that is neither's answers 404, the same as one that is gone. Must be mounted behind clientauth.Middleware.
func DoulaPictureHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return clientauth.SharedHandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		version := c.ID("version")
		staffID, err := readablePictureHolder(r.Context(), c.Tx, c.EngagementID, version)
		if errors.Is(err, sql.ErrNoRows) && c.Support == nil {
			staffID, err = pickPictureHolder(r.Context(), c.Tx, c.EngagementID, version)
		}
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

func visitPictureHolder(ctx context.Context, tx *sql.Tx, engagementID, version string) (staffID string, err error) {
	if err := tx.QueryRowContext(ctx,
		`SELECT s.id::text
		   FROM staff s
		  WHERE s.picture_version = $1
		    AND `+portalpicture.ReadableBy("s.id", "$2", "$3"),
		version, engagementID, clock.Now(ctx),
	).Scan(&staffID); err != nil {
		return "", fmt.Errorf("portal: read picture holder: %w", err)
	}
	return staffID, nil
}

// pickPictureHolder is the Doula with version among those the Client is asked
// to pick from (#4289), who are not on the care yet.
func pickPictureHolder(ctx context.Context, tx *sql.Tx, engagementID, version string) (staffID string, err error) {
	pick, err := doulapick.ForClient(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("portal: read pick picture: %w", err)
	}
	if staffID = pick.PictureHolder(version); staffID == "" {
		return "", sql.ErrNoRows
	}
	return staffID, nil
}
