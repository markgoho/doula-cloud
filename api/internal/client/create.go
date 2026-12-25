package client

import (
	"encoding/json/jsontext"
	"net/http"
	"reflect"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/contact"
	"doula-cloud/api/internal/staffauth"
)

// CreateRequest is the body of a Client save. Every field but GivenName
// is optional -- intake is often typed on a phone by someone on call, and
// a fake value is worse than an empty one (ADR-0017). Override, when
// true, is ADR-0017's "No, a different person": it lets the write proceed
// even though FindCollisions found a hit. There is no "this is her" flag
// here -- taking that path means editing the existing Client instead of
// calling this endpoint at all.
type CreateRequest struct {
	Record
	Override bool `json:"override"`
	// ConsultationRequestID, when set, makes this save the add of that
	// Consultation Request as a Client (#3177): the Client's email and
	// phone are the request's own, read here and never from this body, and
	// the save marks the request added in the same transaction.
	ConsultationRequestID string `json:"consultationRequestId,omitempty"`
	// DraftID, when set, is the writer's own draft this save finishes (#1715),
	// deleted in the same transaction.
	DraftID string `json:"draftId,omitempty"`
}

// CreateConflict is a refused create's data: the matches that stopped the
// write, so the screen can print "this is her" / "no, a different
// person" -- the matches are what the prompt needs, per ADR-0017.
type CreateConflict struct {
	Matches []Match `json:"matches"`
}

// CreateResponse is the 409 body a create answers with: the shared error
// envelope, with the matches in Conflict when they are what refused it, and
// without them for any other 409 (docs/api-design.md).
type CreateResponse struct {
	apierr.APIError
	Conflict CreateConflict `json:"conflict,omitzero"`
}

// CreateHandler saves a free-standing Client: lookup-before-insert, no
// Engagement, no Credit spent. Owner, Admin, or employee Doula only -- a
// contractor originates no Client at a Practice she does not belong to
// (ADR-0017); the clients_insert RLS policy enforces the same rule
// independently, so this check exists only to hand back a distinguishable
// error instead of a bare policy-denied failure. The lookup runs
// FindCollisions -- ADR-0017's amendment's exact-key predicate, not
// substring recall -- since nothing about this record exists yet to
// substitute a name on; any hit is a possible-duplicate question, which
// intake's own duplicate screen already answers. Must be mounted behind
// staffauth.Middleware.
func CreateHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if refuseContractor(w, c) {
			return
		}

		var req CreateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.ConsultationRequestID != "" {
			// takeRequestContact replaces both with the request's own, so
			// what the body sent is not checked for a format it never keeps.
			req.Email, req.Phone = "", ""
		}
		if !normalizeAndValidate(w, &req.Record) {
			return
		}
		if req.ConsultationRequestID != "" && !takeRequestContact(w, r, c, &req) {
			return
		}
		if req.DraftID != "" && !staffauth.ParseUUID(w, "draft", req.DraftID) {
			return
		}

		if !req.Override {
			collisions, err := FindCollisions(r.Context(), c.Tx, c.PracticeID, req.GivenName, req.FamilyName, req.DateOfBirth, req.Email, req.Phone, "")
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if len(collisions) > 0 {
				matches := make([]Match, len(collisions))
				for i, col := range collisions {
					matches[i] = col.Match
				}
				apierr.WriteJSON(w, http.StatusConflict, CreateResponse{
					APIError: conflictEnvelope(msgPossibleDuplicate),
					Conflict: CreateConflict{Matches: matches},
				})
				return
			}
		}

		req.ID = uuid.NewString()
		if err := insertClient(r.Context(), c.Tx, c.PracticeID, req.Record); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// Her key is made in the same transaction that makes her, so a
		// Client and the key sealing her history either both exist or
		// neither does -- ADR-0027. It has to precede recordEvent, which
		// seals the created diff under it.
		if err := clientkey.Ensure(r.Context(), c.Tx, c.PracticeID, req.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := recordEvent(r.Context(), c.Tx, c.PracticeID, req.ID, eventCreated, createdDiff(req.Record), c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if req.DraftID != "" {
			if err := deleteDraft(r.Context(), c, req.DraftID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if req.ConsultationRequestID != "" {
			if err := consultationrequest.MarkAdded(r.Context(), c.Tx, c.PracticeID, req.ConsultationRequestID, req.ID, c.StaffID, clock.Now(r.Context())); err != nil {
				// The Client and her key are already written, and the
				// middleware commits whatever the handler leaves, so the
				// whole save is undone here (#3177): no Client without the
				// request marked, and no request marked without a Client.
				_ = c.Tx.Rollback()
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		w.JSON(http.StatusCreated, req.Record)
	}).Also(reflect.TypeFor[CreateResponse]())
}

// takeRequestContact is the first step of adding a Consultation Request as
// a Client: only an Owner or an Admin may, the request is locked so no
// other act on it runs until this save ends, and the Client's email and
// phone become the request's own. The body's email and phone are
// discarded, so the duplicate check below runs on the keys the request
// holds and a caller cannot attach other contact details to the Client.
// It writes its own refusal and returns false when the save may not go on.
func takeRequestContact(w http.ResponseWriter, r *http.Request, c staffauth.Call, req *CreateRequest) bool {
	if !c.Reader.IsOwnerOrAdmin() {
		apierr.WriteError(w, consultationrequest.MsgNeedsOwnerOrAdmin, http.StatusForbidden)
		return false
	}
	if !staffauth.ParseUUID(w, "consultation request", req.ConsultationRequestID) {
		return false
	}
	waiting, err := consultationrequest.LockWaiting(r.Context(), c.Tx, c.PracticeID, req.ConsultationRequestID)
	if err != nil {
		if !consultationrequest.WriteNotActionable(w, err) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		}
		return false
	}
	req.Email = waiting.Email
	req.Phone = waiting.Phone
	return true
}

// normalizeAndValidate trims every text field in place and confirms
// GivenName (the only required fact -- ADR-0017) and, if set, that
// DateOfBirth parses as YYYY-MM-DD. Writes its own 400 and returns false
// on failure.
// The sentences this package puts in APIError.Details (#488), following
// the GOV.UK rules app/src/lib/formErrors.ts is already gated on and
// apierr's TestDetailsWording holds this side to.
const (
	// MsgGivenNameNeeded is the givenName field, the one part of a Client
	// record that cannot be left out.
	MsgGivenNameNeeded = "Enter the Client's first name"
	// MsgDateOfBirthMalformed is the dateOfBirth field, which may be left
	// empty but has to be a real date when it is given at all.
	MsgDateOfBirthMalformed = "Enter a date of birth as a real date, like 1990-04-23"
	// MsgEmailMalformed and MsgPhoneMalformed are the email and phone
	// fields, which may be left empty but must be readable when given
	// (#3618): an invitation or a text sent to a misread one goes nowhere.
	MsgEmailMalformed = "Enter an email address in the correct format, like name@example.com"
	MsgPhoneMalformed = "Enter a phone number in the correct format, like 585 555 0101"
)

const (
	factEmail = "email"
	factPhone = "phone"
)

func normalizeAndValidate(w http.ResponseWriter, rec *Record) bool {
	rec.GivenName = strings.TrimSpace(rec.GivenName)
	rec.FamilyName = strings.TrimSpace(rec.FamilyName)
	rec.PreferredName = strings.TrimSpace(rec.PreferredName)
	rec.Email = strings.TrimSpace(rec.Email)
	rec.Phone = strings.TrimSpace(rec.Phone)
	rec.AddressLine1 = strings.TrimSpace(rec.AddressLine1)
	rec.AddressLine2 = strings.TrimSpace(rec.AddressLine2)
	rec.AddressLocality = strings.TrimSpace(rec.AddressLocality)
	rec.AddressRegion = strings.TrimSpace(rec.AddressRegion)
	rec.AddressPostalCode = strings.TrimSpace(rec.AddressPostalCode)
	rec.DateOfBirth = strings.TrimSpace(rec.DateOfBirth)
	if len(rec.FieldValues) == 0 {
		rec.FieldValues = jsontext.Value("{}")
	}

	// Both refusals name the field they are about in Details
	// (docs/api-design.md section 7, #488): the Client form and the Client
	// edit form both reach here, and each has a control the summary entry
	// has to be able to send the reader back to.
	problems := map[string]string{}
	if rec.GivenName == "" {
		problems[factGivenName] = MsgGivenNameNeeded
	}
	if rec.DateOfBirth != "" {
		if _, err := time.Parse(time.DateOnly, rec.DateOfBirth); err != nil {
			problems[factDateOfBirth] = MsgDateOfBirthMalformed
		}
	}
	if rec.Email != "" && !contact.Email(rec.Email) {
		problems[factEmail] = MsgEmailMalformed
	}
	if rec.Phone != "" && !contact.Phone(rec.Phone) {
		problems[factPhone] = MsgPhoneMalformed
	}
	rec.Phone = contact.NormalizePhone(rec.Phone)
	if len(problems) > 0 {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "The Client record has fields that cannot be saved", problems)
		return false
	}
	return true
}
