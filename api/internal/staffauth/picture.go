package staffauth

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/profileimage"
	"doula-cloud/api/internal/storedobject"
)

// pictureFormField is the multipart field a picture arrives in, and the
// field its refusals are written against.
const pictureFormField = "picture"

// The refusals a person can cause from the picture form, in GOV.UK's File
// upload words, the same ones the Message attachment uses (#1952). The app
// checks the same limits before it sends, with the same words.
const (
	MsgPictureNeeded    = "Select a picture"
	MsgPictureTooLarge  = "The selected file must be smaller than 5MB"
	MsgPictureEmpty     = "The selected file is empty"
	MsgPictureWrongType = "The selected file must be a JPG or PNG"
	MsgPictureHEIC      = "The selected file is a HEIC photo. Choose a JPG or PNG instead"
	MsgPictureUnread    = "The selected file could not be read as a picture. Choose another"
	MsgPictureTooBig    = "The selected picture is too large. Choose one under 16 megapixels"
	MsgPictureTooSmall  = "The selected picture must be at least 64 by 64 pixels"
)

// maxPictureRequestBytes is the picture's byte limit plus headroom for the
// multipart boundary, so a request just over the limit is refused as too
// large and not misreported as unparseable.
const maxPictureRequestBytes = profileimage.MaxBytes + 64<<10

// pictureCacheForever is the header on a picture asked for by its own
// version: that address never holds a different picture, so a device keeps
// it. private keeps a shared cache from holding it, and nothing here is for
// a person who is not signed in.
const pictureCacheForever = "private, max-age=31536000, immutable"

// PictureResponse is what adding or replacing a picture returns.
type PictureResponse struct {
	PictureVersion string `json:"pictureVersion"`
}

// PictureReference is one Practice member's picture as the Practice session
// carries it: who, and the version their picture is at.
type PictureReference struct {
	StaffID string `json:"staffId"`
	Version string `json:"version"`
}

func pictureObjectPath(staffID, version string) string {
	return storedobject.StaffPictures + staffID + "/" + version + ".jpg"
}

// PictureObjectPath is where a stored picture lives, for the export.
func PictureObjectPath(staffID, version string) string {
	return pictureObjectPath(staffID, version)
}

// PutPictureHandler adds or replaces a Staff member's own picture (#3671).
// Self-only by shape, like the name and the work state: the route carries
// no staff id, and the row written is the one the session resolves to.
//
// The picture is a fact about the person and follows them to every Practice,
// so the route sits outside any Practice. The upload is decoded and encoded
// again as a small square JPEG (profileimage), its type judged by content.
// The new object is written first, then the row changes and one Activity
// entry per Membership is recorded in the same transaction, and the old
// object is deleted once that commits. A failure before the commit deletes
// the new object, so a refused request leaves no file behind.
//
// PUT replaces the picture wholesale, so the route is naturally idempotent
// by convention (docs/api-design.md section 3): a retry stores the same
// picture again under a new version and the old one is deleted.
func PutPictureHandler(db *sql.DB, store objectstore.ObjectStore) apierr.Endpoint[PictureResponse] {
	return apierr.Bind[PictureResponse](selfHandler(db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, self selfStaff) {
		r.Body = http.MaxBytesReader(w, r.Body, maxPictureRequestBytes)
		if err := r.ParseMultipartForm(1 << 20); err != nil { //nolint:gosec // bounded by the MaxBytesReader wrap above
			if _, isTooLarge := errors.AsType[*http.MaxBytesError](err); isTooLarge {
				apierr.WriteFieldError(w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, pictureFormField, MsgPictureTooLarge)
				return
			}
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, pictureFormField, MsgPictureNeeded)
			return
		}
		file, _, err := r.FormFile(pictureFormField)
		if err != nil {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, pictureFormField, MsgPictureNeeded)
			return
		}
		defer func() { _ = file.Close() }()

		stored, err := profileimage.Normalize(file)
		if err != nil {
			writePictureRefusal(w, err)
			return
		}

		version := uuid.NewString()
		path := pictureObjectPath(self.ID, version)
		if err := storedobject.Put(r.Context(), tx, store, path, profileimage.ContentType, bytes.NewReader(stored)); err != nil {
			// coverage:ignore reason: object store failure, exercised by a failing store in handler tests but not every branch here
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		action := activity.ActionPictureAdded
		if self.PictureVersion != "" {
			action = activity.ActionPictureChanged
		}
		if err := savePicture(r.Context(), tx, self.ID, sql.NullString{String: version, Valid: true}, action); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			storedobject.Discard(r.Context(), tx, store, path)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			//
			// The new object stays: a commit that lost its connection may
			// have landed, so storedobject.Sweeper decides from the row.
			return
		}
		if self.PictureVersion != "" {
			forgetPicture(context.WithoutCancel(r.Context()), store, pictureObjectPath(self.ID, self.PictureVersion))
		}
		apierr.WriteJSON(w, http.StatusOK, PictureResponse{PictureVersion: version})
	}))
}

func writePictureRefusal(w http.ResponseWriter, err error) {
	message := MsgPictureUnread
	switch {
	case errors.Is(err, profileimage.ErrEmpty):
		message = MsgPictureEmpty
	case errors.Is(err, profileimage.ErrTooManyBytes):
		apierr.WriteFieldError(w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, pictureFormField, MsgPictureTooLarge)
		return
	case errors.Is(err, profileimage.ErrHEIC):
		message = MsgPictureHEIC
	case errors.Is(err, profileimage.ErrUnsupported):
		message = MsgPictureWrongType
	case errors.Is(err, profileimage.ErrTooManyPixels):
		message = MsgPictureTooBig
	case errors.Is(err, profileimage.ErrTooSmall):
		message = MsgPictureTooSmall
	case errors.Is(err, profileimage.ErrUnreadable):
	default:
		// coverage:ignore reason: the reader failed mid-upload, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	apierr.WriteFieldError(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, pictureFormField, message)
}

// forgetPicture deletes the picture a new one replaced. A failure is logged and
// left to storedobject.Sweeper.
func forgetPicture(ctx context.Context, store objectstore.ObjectStore, path string) {
	if err := store.Delete(ctx, path); err != nil {
		// coverage:ignore reason: object store failure after the commit, not exercised by unit tests
		log.Printf("staffauth: delete picture %s: %v", path, err)
	}
}

// DeletePictureHandler removes a Staff member's own picture. Self-only by
// shape; a person with no picture gets the same 204, so a retry is safe.
func DeletePictureHandler(db *sql.DB, store objectstore.ObjectStore) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](selfHandler(db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, self selfStaff) {
		if self.PictureVersion != "" {
			if err := savePicture(r.Context(), tx, self.ID, sql.NullString{}, activity.ActionPictureRemoved); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			// Before the commit, so a store that cannot delete leaves the
			// picture in place and the person can ask again. An object
			// already gone is a success.
			if err := store.Delete(r.Context(), pictureObjectPath(self.ID, self.PictureVersion)); err != nil {
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
}

// savePicture writes the new version (NULL removes it) and records the
// change on each of the person's Memberships, since Activity is scoped to a
// Practice, in the same transaction.
func savePicture(ctx context.Context, tx *sql.Tx, staffID string, version sql.NullString, action activity.MembershipAction) error {
	if _, err := tx.ExecContext(ctx, `UPDATE staff SET picture_version = $1 WHERE id = $2`, version, staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: save picture: %w", err)
	}
	return recordOwnChange(ctx, tx, staffID, action)
}

// recordOwnChange writes one Activity entry, with nothing in its diff, on each
// Membership of a person who changed a fact of their own.
func recordOwnChange(ctx context.Context, tx *sql.Tx, staffID string, action activity.MembershipAction) error {
	practiceIDs, err := membershipPracticeIDs(ctx, tx, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	diff, err := json.Marshal(struct{}{})
	if err != nil {
		// coverage:ignore reason: an empty struct always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("staffauth: marshal %s diff: %w", action, err)
	}
	for _, practiceID := range practiceIDs {
		if err := activity.Record(ctx, tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectMembership,
			SubjectID:   staffID,
			Action:      string(action),
			Diff:        diff,
			Actor:       activity.StaffActor(staffID),
		}, activity.ScopedTo(practiceID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("staffauth: record %s: %w", action, err)
		}
	}
	return nil
}

// OwnPictureHandler serves a Staff member's own picture, for the shell's
// avatar and the account page. It belongs to no Practice, like the routes
// that change it.
func OwnPictureHandler(db *sql.DB, store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return apierr.Bind[apierr.Blob](selfHandler(db, func(w http.ResponseWriter, r *http.Request, _ *sql.Tx, self selfStaff) {
		ServePicture(w, r, store, self.ID, self.PictureVersion)
	}))
}

// PracticePictureHandler serves a fellow Member's picture to a Staff member
// of the same Practice. The row is read through the Practice's own RLS and
// filtered to a Membership here as well, the same posture the attachment
// read takes: the staff id is attacker-supplied. A person who has left, or
// who never belonged, answers 404 like one with no picture.
func PracticePictureHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return apierr.Bind[apierr.Blob](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		var version sql.NullString
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT s.picture_version::text
			   FROM staff s
			   JOIN practice_memberships pm ON pm.staff_id = s.id
			  WHERE s.id = $1 AND pm.practice_id = $2`,
			c.ID("staffId"), c.PracticeID,
		).Scan(&version)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && !version.Valid) {
			apierr.WriteError(w, "Picture not found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		ServePicture(w, r, store, c.ID("staffId"), version.String)
	}, PathID("staff member", "staffId")))
}

// ServePicture streams the object at version, for every route that serves a
// picture, the portal's among them. The address it answers is cached for good
// only when the request names the version it holds: a bare address is asked
// again every time, so it can never show a stale picture.
func ServePicture(w http.ResponseWriter, r *http.Request, store objectstore.ObjectStore, staffID, version string) {
	if version == "" {
		apierr.WriteError(w, "Picture not found", http.StatusNotFound)
		return
	}
	// jscpd:ignore-start -- an object read and its two refusals, as the attachment download makes them for its own path
	obj, err := store.Get(r.Context(), pictureObjectPath(staffID, version))
	if errors.Is(err, objectstore.ErrNotFound) {
		apierr.WriteError(w, "Picture not found", http.StatusNotFound)
		return
	}
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	defer func() { _ = obj.Close() }()
	// jscpd:ignore-end

	w.Header().Set("Content-Type", profileimage.ContentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.URL.Query().Get("v") == version {
		w.Header().Set("Cache-Control", pictureCacheForever)
	} else {
		w.Header().Set("Cache-Control", "private, no-cache")
	}
	// coverage:ignore reason: response streaming failure, not exercised by unit tests
	if _, err := io.Copy(w, obj); err != nil {
		return
	}
}

// practicePictures lists the pictures of the Practice's Members, so the app
// draws each from the Practice session it already reads, with no request of
// its own per person.
func practicePictures(ctx context.Context, tx *sql.Tx, practiceID string) ([]PictureReference, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT s.id::text, s.picture_version::text
		   FROM practice_memberships pm
		   JOIN staff s ON s.id = pm.staff_id
		  WHERE pm.practice_id = $1 AND s.picture_version IS NOT NULL
		  ORDER BY pm.created_at, s.id`,
		practiceID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("staffauth: list pictures: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var refs []PictureReference
	for rows.Next() {
		var ref PictureReference
		if err := rows.Scan(&ref.StaffID, &ref.Version); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("staffauth: scan picture: %w", err)
		}
		refs = append(refs, ref)
	}
	// coverage:ignore reason: row iteration failure, not exercised by unit tests
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("staffauth: iterate pictures: %w", err)
	}
	return refs, nil
}

// selfHandler runs fn for the signed-in Staff member's own row, which every
// route on their own picture starts from.
func selfHandler(db *sql.DB, fn func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, self selfStaff)) http.Handler {
	return authn.Handler(db, authn.TierStaff, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string) {
		self, ok := requireSelf(w, r, tx, uid)
		if !ok {
			return
		}
		fn(w, r, tx, self)
	})
}
