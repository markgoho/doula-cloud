package message

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/storedobject"
)

const (
	attachmentFormField = "attachment"
	bodyFormField       = "body"
)

// The refusals a person can cause from the compose form, in GOV.UK's File
// upload words (#1952). Each is written with apierr.WriteFieldError under
// the form field it is about, so the app shows it against that control,
// and the app's own check before sending uses the same words.
const (
	MsgAttachmentTooLarge  = "The selected file must be smaller than 10MB"
	MsgAttachmentEmpty     = "The selected file is empty"
	MsgAttachmentWrongType = "The selected file must be a JPG, PNG, GIF, WEBP or PDF"
	MsgAttachmentUnread    = "The selected file couldn't be uploaded – try again"
	MsgMessageOrFile       = "Enter a message or select a file"
)

// CreateRequest is the body of a text-only (application/json)
// create-Message request. A multipart/form-data request instead carries a
// "body" field and an optional "attachment" file field -- see
// decodeMultipartCreate.
//
// ClosesVisitRequestID, from a Staff member only, closes the Client's waiting
// Visit Request on this Engagement in the same transaction as the reply
// (#3685). A multipart request carries it as the closesVisitRequestId field.
type CreateRequest struct {
	Body                 string `json:"body"`
	ClosesVisitRequestID string `json:"closesVisitRequestId"`
}

// composed is a create-Message request after decoding.
type composed struct {
	body       string
	closes     string
	attachment *attachmentInfo
}

// attachmentInfo describes an attachment already validated, ready to upload
// to objectPath and persist alongside its Message row.
type attachmentInfo struct {
	file        multipart.File
	objectPath  string
	contentType string
	filename    string
	byteSize    int64
}

// CreateHandler posts a Message, with an optional single image/PDF
// attachment, to an Engagement's thread as the calling Staff member. Any
// Staff member with access to the Practice may post -- there is no
// per-role restriction, unlike visit.CreateHandler's Doula-only rule,
// since #58's thread has no per-Staff-member sub-threads. On success,
// notifies the Client's registered push subscription(s) (#61) before
// responding. Must be mounted behind staffauth.Middleware.
func CreateHandler(store objectstore.ObjectStore, pusher push.Pusher) apierr.Endpoint[Message] {
	return staffauth.HandlerOf(func(w apierr.Reply[Message], r *http.Request, c staffauth.Call) {
		postMessage(w, r, c.Tx, store, pusher, c.EngagementID, sender{kind: senderTypeStaff, id: c.StaffID})
	}, staffauth.Engagement())
}

// sender is who wrote a Message: a Staff member or a Client, and for a
// Client's side, the Support Person who wrote it if the Client did not.
type sender struct {
	kind    SenderType
	id      string
	support *clientauth.SupportPerson
}

// postMessage decodes a create-Message request, stores the Message on
// engagementID's thread as from, notifies the recipient and answers
// 201. Shared by CreateHandler and ClientCreateHandler.
func postMessage(w apierr.Reply[Message], r *http.Request, tx *sql.Tx, store objectstore.ObjectStore, pusher push.Pusher, engagementID string, from sender) {
	// Before the body is read, so a refused Message stores no attachment.
	// A Client of an erased or merged record already cannot reach this
	// thread (her portal link is removed or moved), so for her this is
	// the declared backstop; for Staff it is the refusal.
	if !clientstanding.ActSendMessage.RequireForEngagement(w, r, tx, engagementID) {
		return
	}
	messageID := uuid.NewString()
	in, ok := decodeCreate(w, r, engagementID, messageID, apierr.MsgInternalError)
	if !ok {
		return
	}
	if in.attachment != nil {
		defer func() { _ = in.attachment.file.Close() }()
	}
	// Every refusal comes before the upload, so a refused Message stores none.
	if in.closes != "" && !lockRequestToClose(w, r, tx, from.kind, engagementID, in.closes) {
		return
	}

	fail := func(ctx context.Context) {
		if in.attachment != nil {
			storedobject.Discard(ctx, tx, store, in.attachment.objectPath)
		}
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	}
	if a := in.attachment; a != nil {
		if err := storedobject.Put(r.Context(), tx, store, a.objectPath, a.contentType, a.file); err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}
	item, err := insertMessage(r.Context(), tx, messageID, engagementID, from, in.body, in.attachment)
	if err != nil {
		fail(r.Context())
		return
	}
	if in.closes != "" {
		if err := closeRequest(r.Context(), tx, engagementID, in.closes, from.id, messageID); err != nil {
			fail(r.Context())
			return
		}
	}

	notifyRecipient(r.Context(), tx, pusher, engagementID, from.kind)
	writeCreated(w, item)
}

// decodeCreate reads a create-Message request, branching on Content-Type:
// multipart/form-data carries text plus an optional attachment,
// application/json (the original shape) stays text-only. Branching here,
// rather than switching the endpoint to multipart-only, keeps the
// existing JSON contract intact -- an additive change, per
// docs/api-design.md -- since #60 only adds an *optional* attachment.
// Writes its own error response and returns ok=false on failure.
func decodeCreate(w http.ResponseWriter, r *http.Request, engagementID, messageID, internalErrorMsg string) (composed, bool) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		req, ok := decodeCreateRequest(w, r)
		return composed{body: req.Body, closes: strings.TrimSpace(req.ClosesVisitRequestID)}, ok
	}
	return decodeMultipartCreate(w, r, engagementID, messageID, internalErrorMsg)
}

// decodeMultipartCreate parses a multipart/form-data create-Message
// request and, if it carries an attachment, validates it -- "size/content-type
// validation happens in the handler before Put is called", per #60's AC. The
// caller uploads it, and closes its file. r.Body is wrapped in
// http.MaxBytesReader first so an oversized request is rejected while
// parsing, before any of it reaches the ObjectStore.
func decodeMultipartCreate(w http.ResponseWriter, r *http.Request, engagementID, messageID, internalErrorMsg string) (composed, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, apierr.MaxFormBodyBytes)
	if err := r.ParseMultipartForm(1 << 20); err != nil { //nolint:gosec // bounded by the MaxBytesReader wrap above, not unbounded
		// A request that trips MaxBytesReader is still "attachment too
		// large" from the caller's point of view -- report the same 413
		// as the post-parse header.Size check below, rather than letting
		// the parse-boundary leak out as a different status code for what
		// is, to the caller, the same failure.
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			apierr.WriteFieldError(w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, attachmentFormField, MsgAttachmentTooLarge)
			return composed{}, false
		}
		apierr.WriteError(w, "We couldn't read this upload. Try again.", http.StatusBadRequest)
		return composed{}, false
	}

	in := composed{
		body:   strings.TrimSpace(r.FormValue(bodyFormField)),
		closes: strings.TrimSpace(r.FormValue(closesFormField)),
	}

	file, header, err := r.FormFile(attachmentFormField)
	switch {
	case errors.Is(err, http.ErrMissingFile):
		if in.body == "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, bodyFormField, MsgMessageOrFile)
			return composed{}, false
		}
		return in, true
	case err != nil:
		// coverage:ignore reason: r.FormFile only returns a non-ErrMissingFile error on a
		// filesystem-level failure opening an already-parsed part, not exercised by unit tests
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, attachmentFormField, MsgAttachmentUnread)
		return composed{}, false
	}

	info, ok := validateAttachment(w, file, header, engagementID, messageID, internalErrorMsg)
	if !ok {
		_ = file.Close()
		return composed{}, false
	}
	in.attachment = info
	return in, true
}

// acceptedAttachmentTypes is the exact list MsgAttachmentWrongType names,
// as http.DetectContentType reports each one (#1977). It is #56's "an
// image or a PDF" narrowed to the images every browser shows inline,
// since both screens show an image attachment as a preview. HEIC is not
// on it: the sniff cannot read it, and only Safari can show it. The app's
// messageAttachment.ts checks the same list before sending.
var acceptedAttachmentTypes = map[string]bool{
	"image/jpeg":      true,
	"image/png":       true,
	"image/gif":       true,
	"image/webp":      true,
	"application/pdf": true,
}

// validAttachmentContentType reports whether contentType, as sniffed, is
// on acceptedAttachmentTypes.
func validAttachmentContentType(contentType string) bool {
	return acceptedAttachmentTypes[contentType]
}

// validateAttachment enforces the ~10MB size cap and the
// acceptedAttachmentTypes list (JPEG, PNG, GIF, WebP or PDF) on an
// uploaded file, sniffing the real content type
// via http.DetectContentType rather than trusting the client-declared
// header (trivially spoofable) -- the sniffed type is also what's
// persisted, so the download endpoint later serves back the type that was
// actually validated. The path it gives the file is scoped by
// engagementID/messageID.
func validateAttachment(w http.ResponseWriter, file multipart.File, header *multipart.FileHeader, engagementID, messageID, internalErrorMsg string) (*attachmentInfo, bool) {
	if header.Size > apierr.MaxFormFileBytes {
		apierr.WriteFieldError(w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, attachmentFormField, MsgAttachmentTooLarge)
		return nil, false
	}
	// Before the sniff: http.DetectContentType calls no bytes at all
	// "text/plain", so an empty file would otherwise be told it is the
	// wrong type when the true reason is that it holds nothing (#1952).
	if header.Size == 0 {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, attachmentFormField, MsgAttachmentEmpty)
		return nil, false
	}

	sniff := make([]byte, 512)
	n, err := io.ReadFull(file, sniff)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		// coverage:ignore reason: a parsed multipart.File failing mid-read is a
		// filesystem-level failure, not exercised by unit tests
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, attachmentFormField, MsgAttachmentUnread)
		return nil, false
	}
	contentType := http.DetectContentType(sniff[:n])
	if !validAttachmentContentType(contentType) {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, attachmentFormField, MsgAttachmentWrongType)
		return nil, false
	}

	if _, err := file.Seek(0, io.SeekStart); err != nil {
		// coverage:ignore reason: multipart.File always supports Seek in practice, not exercised by unit tests
		apierr.WriteError(w, internalErrorMsg, http.StatusInternalServerError)
		return nil, false
	}

	return &attachmentInfo{
		file:        file,
		objectPath:  fmt.Sprintf(storedobject.MessageAttachments+"%s/%s", engagementID, messageID),
		contentType: contentType,
		filename:    header.Filename,
		byteSize:    header.Size,
	}, true
}

// decodeCreateRequest decodes and validates a CreateRequest body, shared by
// CreateHandler and ClientCreateHandler so the "text required, trimmed"
// rule lives in one place. Writes its own error response and returns
// ok=false on failure.
func decodeCreateRequest(w http.ResponseWriter, r *http.Request) (CreateRequest, bool) {
	var req CreateRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return CreateRequest{}, false
	}
	req.Body = strings.TrimSpace(req.Body)
	if req.Body == "" {
		// The same words as the multipart path's: the app sends JSON only
		// when no file is chosen, so an empty compose form lands here.
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, bodyFormField, MsgMessageOrFile)
		return CreateRequest{}, false
	}
	return req, true
}

// writeCreated writes item as a 201 JSON response, shared by CreateHandler
// and ClientCreateHandler.
func writeCreated(w apierr.Reply[Message], item Message) {
	w.JSON(http.StatusCreated, item)
}

// insertMessage writes a Message row from the calling Staff or Client
// identity (from picks which) and returns it in the same Message
// shape ListHandler uses, so the frontend can append the response
// directly without a refetch. Unlike listMessages' COALESCE across two
// LEFT JOINs for a polymorphic sender, the sender here is always the
// caller, so a single lookup (picked by resolveSenderName) is enough.
// attachment is nil for a text-only Message; body is stored as NULL
// (rather than an empty string) for an attachment-only Message, matching
// 00008_messaging.sql's "body nullable if attachment-only" intent.
func insertMessage(ctx context.Context, tx *sql.Tx, messageID, engagementID string, from sender, body string, attachment *attachmentInfo) (Message, error) {
	msg := Message{
		MessageID:  messageID,
		SenderType: from.kind,
		SenderID:   from.id,
		Body:       body,
		WrittenAt:  devicetime.From(ctx),
	}
	var supportPersonID sql.NullString
	if from.support != nil {
		supportPersonID = sql.NullString{String: from.support.ID, Valid: true}
		msg.SupportPersonID = from.support.ID
	}

	var bodyArg sql.NullString
	if body != "" {
		bodyArg = sql.NullString{String: body, Valid: true}
	}

	var objectPath, contentType, filename sql.NullString
	var byteSize sql.NullInt64
	if attachment != nil {
		objectPath = sql.NullString{String: attachment.objectPath, Valid: true}
		contentType = sql.NullString{String: attachment.contentType, Valid: true}
		filename = sql.NullString{String: attachment.filename, Valid: true}
		byteSize = sql.NullInt64{Int64: attachment.byteSize, Valid: true}
		msg.AttachmentContentType = attachment.contentType
		msg.AttachmentFilename = attachment.filename
	}

	err := tx.QueryRowContext(ctx,
		`INSERT INTO messages (id, engagement_id, sender_type, sender_id, body,
			attachment_object_path, attachment_content_type, attachment_byte_size, attachment_filename, support_person_id, written_on_device_at, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, coalesce($12, now()))
		 RETURNING created_at`,
		messageID, engagementID, from.kind, from.id, bodyArg,
		objectPath, contentType, byteSize, filename, supportPersonID, msg.WrittenAt, devicetime.Received(ctx),
	).Scan(&msg.CreatedAt)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return Message{}, fmt.Errorf("message: insert message: %w", err)
	}

	name, err := resolveSenderName(ctx, tx, from)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return Message{}, err
	}
	msg.SenderName = name

	return msg, nil
}

// resolveSenderName looks up the display name of the Staff or Client that
// sent a Message. A Client's is her preferred name -- the conversation
// name every Message thread reads, per ADR-0017's read table -- computed
// by personname.Preferred rather than a second inline COALESCE.
func resolveSenderName(ctx context.Context, tx *sql.Tx, from sender) (string, error) {
	if from.support != nil {
		return from.support.Name, nil
	}
	if from.kind == senderTypeClient {
		var givenName string
		var preferredName sql.NullString
		if err := tx.QueryRowContext(ctx,
			`SELECT given_name, preferred_name FROM clients WHERE id = $1`, from.id,
		).Scan(&givenName, &preferredName); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", fmt.Errorf("message: resolve sender name: %w", err)
		}
		return personname.Preferred(givenName, preferredName.String), nil
	}

	var name string
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err := tx.QueryRowContext(ctx, `SELECT name FROM staff WHERE id = $1`, from.id).Scan(&name); err != nil {
		return "", fmt.Errorf("message: resolve sender name: %w", err)
	}
	return name, nil
}
