package client

import (
	"context"
	"net/http"
	"reflect"
	"strings"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/staffauth"
)

// EditRequest is the body of a Client edit: a full replacement of Record,
// the same "object is the whole state" convention contracts.PutContract
// uses for Values. Override is ADR-0017's amendment: the single
// deliberate "No, a different person" act that answers either gate --
// gate one's substitution block, or gate two's possible-duplicate
// question -- and skips FindCollisions entirely on retry. Gate two's
// other answer, "This is her", is not a flag here: it is MergeHandler, a
// different endpoint, because it writes a different record (the match)
// and tombstones this one.
type EditRequest struct {
	Record
	Override bool `json:"override"`
	// EndPortalAccess confirms a save that ends the Client's portal access
	// (#4318). Without it such a save is refused.
	EndPortalAccess bool `json:"endPortalAccess,omitzero"`
}

// EditConflict is a refused edit's data -- ADR-0017's amendment,
// one wire shape for both gates. Substitution true is gate one: a name
// column changed and the result is exactly another Client's given and
// family name; Matches is just the substituted-into record(s), and
// Override is the only next step. Substitution false is gate two: a
// possible duplicate, asked rather than blocked, where each match's
// WouldSurvive says which side a "This is her" answer on it would keep
// -- computed here, not by the frontend, so the changes it lists are the
// changes MergeHandler would actually make (direction never depends on
// which record is open).
//
// There is no MergeOffered any more (#813, ADR-0040). It said whether
// "This is her" was available at all, and its answer was always "only
// while the record being edited holds no Engagement, no Engagement
// Request and no portal account" -- which is exactly the case the true
// merge now covers. Attachment decides which record survives; it no
// longer decides whether the question may be asked.
type EditConflict struct {
	Matches      []CollisionMatch `json:"matches"`
	Substitution bool             `json:"substitution"`
}

// EditConflictResponse is the 409 body an edit answers with: the shared
// error envelope (docs/api-design.md), so an erased or merged record's
// plain refusal is this type with no Conflict, and a gate's refusal
// carries its data in Conflict.
type EditConflictResponse struct {
	apierr.APIError
	Conflict EditConflict `json:"conflict,omitzero"`
}

const (
	msgEditSubstitution  = "Another Client on file has that name."
	msgPossibleDuplicate = "A Client on file may be the same person."
)

// CollisionMatch is one Match FindCollisions turned up, plus whether it
// would survive a merge -- meaningless (and left false) on gate one,
// which offers no merge.
type CollisionMatch struct {
	Match
	WouldSurvive bool `json:"wouldSurvive"`
	// CareDoulaNames is every Doula who held any of the matched record's
	// care, the latest care's first, each once, as SearchMatch.CareDoulaNames
	// reads, but set for a single piece of care too. A contractor Doula may
	// not search Clients, so it is never set for her.
	CareDoulaNames []string `json:"careDoulaNames,omitempty"`
}

func collisionMatch(ctx context.Context, c staffauth.Call, col Collision) (CollisionMatch, error) {
	out := CollisionMatch{Match: col.Match}
	if c.Reader.IsAmbientContractor() {
		return out, nil
	}
	names, err := allCareDoulaNames(ctx, c.Tx, col.Engagements)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CollisionMatch{}, err
	}
	out.CareDoulaNames = names
	return out, nil
}

func conflictEnvelope(message string) apierr.APIError {
	return apierr.APIError{Code: apierr.CodeConflict, Message: message}
}

// writeConflict writes a 409 EditConflictResponse, the shared tail of
// both gates below.
func writeConflict(w http.ResponseWriter, message string, conflict EditConflict) {
	apierr.WriteJSON(w, http.StatusConflict, EditConflictResponse{
		APIError: conflictEnvelope(message),
		Conflict: conflict,
	})
}

// EditHandler saves changes to an existing Client. Whoever may read a
// Client may edit her -- ADR-0017's "edit follows read" -- so access is
// Reader.CanAccessClient, the contractor carve-out included. Unless
// Override is set, the collision predicate (FindCollisions) re-runs
// against the edited values, excluding her own row, and sorts a hit into
// one of ADR-0017's amendment's two gates: gate one blocks a name
// substitution, gate two asks about a possible duplicate and writes
// nothing until it is answered. Changing the email revokes any pending
// portal invite in the same transaction. Must be mounted behind
// staffauth.Middleware.
func EditHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		old, ok := requireRecord(w, r, c, c.ClientID)
		if !ok {
			return
		}

		// Only a live record is editable. An erased one (ADR-0027) has no
		// key, so recordEvent could not seal the edit's diff anyway, and a
		// tombstone (ADR-0017's amendment) is refused by clients_update's
		// USING clause (00171), which would match zero rows on the UPDATE
		// below rather than error. The refusal is here, at the top and in
		// words, rather than a sealing failure or a 200 that wrote nothing.
		if !clientstanding.ActEdit.Require(w, r, c.Tx, c.ClientID) {
			return
		}

		var req EditRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !normalizeAndValidate(w, &req.Record) {
			return
		}
		req.ID = c.ClientID

		if !req.Override {
			collisions, err := FindCollisions(r.Context(), c.Tx, c.PracticeID, req.GivenName, req.FamilyName, req.DateOfBirth, req.Email, req.Phone, c.ClientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}

			// "A name column changed in this edit" reads all three name
			// columns, including preferred -- gate one's own equality test
			// (FindCollisions' NameSubstitution) compares given and family
			// name only, never preferred, because two Clients can both be
			// called Bex (#727's resolution).
			nameChanged := !strings.EqualFold(strings.TrimSpace(old.GivenName), strings.TrimSpace(req.GivenName)) ||
				!strings.EqualFold(strings.TrimSpace(old.FamilyName), strings.TrimSpace(req.FamilyName)) ||
				!strings.EqualFold(strings.TrimSpace(old.PreferredName), strings.TrimSpace(req.PreferredName))
			if nameChanged {
				var substitutions []CollisionMatch
				for _, col := range collisions {
					if col.NameSubstitution {
						match, err := collisionMatch(r.Context(), c, col)
						if err != nil {
							// coverage:ignore reason: DB query failure, not exercised by unit tests
							apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
							return
						}
						substitutions = append(substitutions, match)
					}
				}
				if len(substitutions) > 0 {
					writeConflict(w, msgEditSubstitution, EditConflict{Matches: substitutions, Substitution: true})
					return
				}
			}

			if len(collisions) > 0 {
				sourceAttached, sourceCreatedAt, err := mergeFacts(r.Context(), c.Tx, c.ClientID)
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
					return
				}

				matches := make([]CollisionMatch, len(collisions))
				for i, col := range collisions {
					otherAttached, err := isAttachedRecord(r.Context(), c.Tx, col.ID)
					if err != nil {
						// coverage:ignore reason: DB query failure, not exercised by unit tests
						apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
						return
					}
					matches[i], err = collisionMatch(r.Context(), c, col)
					if err != nil {
						// coverage:ignore reason: DB query failure, not exercised by unit tests
						apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
						return
					}
					matches[i].WouldSurvive = resolveMergeDirection(sourceAttached, otherAttached, sourceCreatedAt, col.CreatedAt)
				}
				writeConflict(w, msgPossibleDuplicate, EditConflict{Matches: matches})
				return
			}
		}

		ending, ok := portalAccessEnding(w, r, c.Tx, []string{c.ClientID}, req.Record, req.EndPortalAccess)
		if !ok {
			return
		}

		if err := updateClient(r.Context(), c.Tx, c.ClientID, req.Record); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if diff := diffRecords(old, req.Record); len(diff) > 0 {
			if err := recordEvent(r.Context(), c.Tx, c.PracticeID, c.ClientID, eventUpdated, diff, c.StaffID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if old.Email != req.Email {
			if _, err := portalinvite.Revoke(r.Context(), c.Tx, c.ClientID, c.StaffID, portalinvite.RevokedEmailChanged, clock.Now(r.Context()).UTC()); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		if !finishPortalAccessEnd(w, r, c.Tx, c.PracticeID, c.StaffID, ending) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return
		}

		w.JSON(http.StatusOK, req.Record)
	}, staffauth.Client()).Also(reflect.TypeFor[EditConflictResponse]())
}
