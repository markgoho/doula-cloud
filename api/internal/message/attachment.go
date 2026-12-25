package message

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/staffauth"
)

// AttachmentHandler streams a Message's stored attachment back to the
// calling Staff member, narrowed by ADR-0008's attachment rule for a
// contractor Doula, same as ListHandler. Must be mounted behind
// staffauth.Middleware.
func AttachmentHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c staffauth.Call) {
		serveAttachment(w, r, c.Tx, store, c.EngagementID, c.ID("messageId"))
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("message", "messageId"))
}

// ClientAttachmentHandler mirrors AttachmentHandler for the Client-portal
// population: clientauth.Middleware has already scoped the caller to
// their own Engagement (same reasoning as ClientListHandler), so no extra
// ownership check is needed here. Must be mounted behind
// clientauth.Middleware.
func ClientAttachmentHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return clientauth.SharedHandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		serveAttachment(w, r, c.Tx, store, c.EngagementID, c.ID("messageId"))
	}, clientauth.PathID("message", "messageId"))
}

// serveAttachment looks up messageID's attachment metadata, filtered by
// engagementID -- messageID alone is attacker-supplied, so this app-layer
// filter runs on top of messages' own RLS, the same posture listMessages
// takes -- then streams the object's bytes from store. Shared by
// AttachmentHandler and ClientAttachmentHandler.
func serveAttachment(w http.ResponseWriter, r *http.Request, tx *sql.Tx, store objectstore.ObjectStore, engagementID, messageID string) {
	var objectPath, contentType, filename sql.NullString
	err := tx.QueryRowContext(r.Context(),
		`SELECT attachment_object_path, attachment_content_type, attachment_filename
		 FROM messages WHERE id = $1 AND engagement_id = $2`,
		messageID, engagementID,
	).Scan(&objectPath, &contentType, &filename)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !objectPath.Valid) {
		apierr.WriteError(w, "This attachment can't be found", http.StatusNotFound)
		return
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	obj, err := store.Get(r.Context(), objectPath.String)
	if errors.Is(err, objectstore.ErrNotFound) {
		apierr.WriteError(w, "This attachment can't be found", http.StatusNotFound)
		return
	}
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	defer func() { _ = obj.Close() }()

	w.Header().Set("Content-Type", contentType.String)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename.String))
	// coverage:ignore reason: response streaming failure, not exercised by unit tests
	if _, err := io.Copy(w, obj); err != nil {
		return
	}
}
