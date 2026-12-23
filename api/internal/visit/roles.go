package visit

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
)

// doulaRole is the practice_role enum member (00002_practice_staff_tenancy.sql)
// this package cares about. It is the role that puts a person on a birth:
// a Visit can only ever be assigned to a holder of it, and a Staff member
// logging a Visit for *herself* must hold it. Naming somebody else is a
// different act with a different rule -- see resolveAssignee below.
const doulaRole = "doula"

// resolveAssignee decides who a Visit is for, whether this caller may say
// so, and whether that person is to be granted an attachment -- writing
// the refusal itself when she may not (#268, #914). It is the one place
// the assignment is decided, so the create and the reassign path cannot
// drift apart on who may be named, who is eligible, or who gets attached.
//
// Two different acts hide behind one field. Logging a Visit for yourself
// is the Doula's own act, and needs the Doula role -- an Owner or Admin
// who is not also a Doula has no self to fall back on, so an absent
// assignee is a refusal for her rather than a silent self-assignment.
// Naming somebody else is scheduling, which GLOSSARY.md's Attachment entry
// and ADR-0006 both put with the Owner and the Admin ("booking a Visit
// means picking a Doula -- an Admin who cannot read the roster cannot do
// the job the glossary gives her"), and never with a plain Doula: she
// cannot read the Staff roster, so she has no list to pick a colleague
// from in the first place.
//
// requested == nil means "me" -- an absent assignee on create. An
// explicit id equal to the caller's own takes the self path too, so an
// Admin who is also a Doula naming herself is not held to the stricter
// rule for no reason.
//
// grants is whether the Visit is to write a granted attachment for the
// person it lands on. It is the answer of the one rule for who is
// attached without an Offer (attachment.Membership.WhyNotAttachable),
// asked of that person and never of the caller: for a colleague,
// decideEligible reads her Membership; for the caller herself,
// her own Reader already carries it and no second query is needed. An
// employee Doula is granted one, and so is a Doula who holds Owner or
// Admin whatever her Employment type is (#1625). A contractor who holds
// neither is not -- see grantAssignee.
func resolveAssignee(w http.ResponseWriter, r *http.Request, c staffauth.Call, engagementID string, requested *string) (staffID string, grants, ok bool) {
	who, refused, err := decideAssignee(r.Context(), c, engagementID, requested)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false, false
	}
	if refused != nil {
		refused.write(w)
		return "", false, false
	}
	return who.staffID, who.grants, true
}

// assignee is who a Visit is put on, and whether that grants an attachment.
type assignee struct {
	staffID string
	grants  bool
}

// decideAssignee is resolveAssignee's decision, with nothing written.
func decideAssignee(ctx context.Context, c staffauth.Call, engagementID string, requested *string) (assignee, *refusal, error) {
	if requested == nil || *requested == c.StaffID {
		if !c.Reader.Has(doulaRole) {
			return assignee{}, &refusal{
				status:  http.StatusForbidden,
				message: "You do not hold the Doula role, so you cannot log a Visit for yourself. Name the colleague this Visit is for.",
			}, nil
		}
		return assignee{staffID: c.StaffID, grants: attachment.OfReader(c.Reader).WhyNotAttachable() == attachment.Attachable}, nil, nil
	}
	if !c.Reader.IsOwnerOrAdmin() {
		return assignee{}, &refusal{
			status:  http.StatusForbidden,
			message: "Only an Owner or an Admin can assign a Visit to another Staff member",
		}, nil
	}
	return decideEligible(ctx, c, engagementID, *requested)
}

// decideEligible runs the three rules a *named* Staff member has
// to pass before a Visit can be put on her:
// she is a Staff member at this Practice, her Membership carries the
// Doula role, and -- if she is a contractor who holds neither Owner nor
// Admin -- she already holds the open granted attachment her own
// acceptance of an Offer opened. Each refusal carries its own message, so
// the caller learns which rule she failed.
//
// Reached only through resolveAssignee, so create (#268) and reassign
// share it by construction: the two are the same act at two moments, and
// a second copy of these rules is exactly how the create path would
// drift more permissive than the reassign path.
//
// Reports whether the named Staff member is to be granted an attachment,
// which is the attachment rule's own answer for her. This package holds
// no comparison of an Employment type: attachment.Membership reads it,
// so the Visit, the Engagement Request, and "Put me on this Engagement"
// cannot disagree about who is attached without an Offer (#1625).
//
// The three rules themselves live in decideNameable (nameable.go), which
// AssigneesHandler's read calls too -- so the picker on the screen and
// the refusal here cannot disagree (#911). What stayed here is the
// gathering of the facts for one named person and the writing of the
// refusal: which rule failed, and the sentence it has always answered
// with, are both unchanged.
func decideEligible(ctx context.Context, c staffauth.Call, engagementID, staffID string) (assignee, *refusal, error) {
	named, err := attachment.ReadMembership(ctx, c.Tx, c.PracticeID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return assignee{}, nil, fmt.Errorf("visit: read assignee's Membership: %w", err)
	}
	why := named.WhyNotAttachable()
	// A contractor who holds neither Owner nor Admin is put on a birth by
	// her own acceptance of an Offer and by nothing else (GLOSSARY.md's
	// Attachment entry), so handing her a Visit is refused unless she
	// already holds the attachment that says she agreed. Read only when
	// that is the one thing in her way, so a Staff member who is not a
	// Doula here still costs one query rather than two.
	attached := false
	if why == attachment.IsContractor {
		attached, err = hasGrantedAttachment(ctx, c.Tx, engagementID, staffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return assignee{}, nil, err
		}
	}
	if reason := decideNameable(named, attached); reason != "" {
		return assignee{}, &refusal{status: http.StatusBadRequest, message: refusalMessage(reason)}, nil
	}
	return assignee{staffID: staffID, grants: why == attachment.Attachable}, nil, nil
}

// hasGrantedAttachment reports whether staffID holds an open, granted
// attachment to engagementID -- the record that she agreed to be on this
// birth, which is the only way a contractor who holds neither Owner nor
// Admin gets onto one.
func hasGrantedAttachment(ctx context.Context, tx *sql.Tx, engagementID, staffID string) (bool, error) {
	var attached bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM engagement_attachments
			WHERE engagement_id = $1 AND staff_id = $2 AND `+grantedAttachmentPredicate+`
		)`,
		engagementID, staffID,
	).Scan(&attached)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return false, fmt.Errorf("visit: check granted attachment: %w", err)
	}
	return attached, nil
}

// grantAssignee writes the granted attachment the Visit's assignee gets,
// when she is one to get it. Naming a Doula on a Visit puts her on this
// birth, which is a granted attachment, not the accrual
// staffauth.AttachingWrite's seam mints -- ADR-0008 names Visit-create
// and Visit-reassign as the two places granted is written explicitly. No
// fee rides it: a fee is only ever copied from an Offer. attached_by is
// the acting person, who is the caller whether she named herself or a
// colleague.
//
// Only for a person the attachment rule admits, though: grants is
// resolveAssignee's answer. GLOSSARY.md's Attachment entry gives a
// contractor who holds neither Owner nor Admin exactly one way onto a
// birth -- her own acceptance of an Offer -- so granting here would let
// her hand herself the reach an Offer exists to ask for. Logging her own
// Visit gets her the seam's accrued record instead, which is a record of
// work and never a key; being *named* by an Owner or Admin needs no
// grant at all, because resolveAssignee has already proved she holds the
// one her acceptance opened.
//
// Both handlers call this once, after their own row write and their own
// activity entry (#914), so the reassign path's rows == 0 404 still
// returns before any attachment is written. It writes the error response
// itself and reports that it did.
//
// The write is attachment.Grant, the one grant every path shares, so it
// records "Doula added" in the Engagement's
// Activity and queues her "added to a client" mail itself (#2567). A Doula
// already granted is left alone: nothing changes, so nothing is recorded.
//
// putOn reports whether this grant put her on the Engagement, which she
// was not on before (#2540), so her one email is "added to a client" and
// queueAssigneeNotice queues no second.
func grantAssignee(w http.ResponseWriter, r *http.Request, c staffauth.Call, engagementID, staffID string, grants bool) (putOn, ok bool) {
	if !grants {
		return false, true
	}
	already, err := hasGrantedAttachment(r.Context(), c.Tx, engagementID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	if already {
		return false, true
	}
	if err := attachment.Grant(r.Context(), c.Tx, c.PracticeID, engagementID, staffID, c.StaffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	return true, true
}

// queueAssigneeNotice queues the one email to the Doula a Visit was put
// on, at creation or by a move, unless she put it on herself (#2540):
// "added to a client" when naming her also put her on the Engagement, so
// she is not mailed twice for one act, and "added to a visit" otherwise.
// The "added to a client" mail is attachment.Grant's, queued by
// grantAssignee, so putOn queues nothing here. It reports whether she
// has an email queued for this act. visitIDs is the whole set when several
// Visits were put on her at once (#4051).
func queueAssigneeNotice(r *http.Request, c staffauth.Call, visitID, staffID string, putOn bool, visitIDs ...string) (bool, error) {
	if staffID == c.StaffID {
		return false, nil
	}
	if putOn {
		return true, nil
	}
	if err := staffnotice.Queue(r.Context(), c.Tx, staffnotice.Notice{
		PracticeID:       c.PracticeID,
		RecipientStaffID: staffID,
		Kind:             staffnotice.KindVisitReassignedTo,
		SubjectID:        visitID,
		TriggeredBy:      c.StaffID,
		VisitIDs:         visitIDs,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("visit: queue assignee notice: %w", err)
	}
	return true, nil
}
