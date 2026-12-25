package staffauth

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachmentstate"
)

// MembershipEvent is one recorded change to a Membership, subject_kind
// 'membership' in the activity log (ADR-0022). Roles and EmploymentType
// are the state after the change; Previous* are the state before, empty
// on a 'joined' event, which has no before.
type MembershipEvent struct {
	PracticeID string
	StaffID    string
	// Type is one of activity's own MembershipAction constants, not a
	// string a caller spells for itself (#1148): the five write sites
	// each passed a bare literal, which made "every Membership event" a
	// claim no reader could check and left every reader of the set
	// hand-copying it.
	Type                   activity.MembershipAction
	PreviousRoles          string // Postgres array literal, e.g. "{owner,doula}"
	Roles                  string
	PreviousEmploymentType string
	EmploymentType         string
	ActorStaffID           string
}

// fromTo is one changed fact's before/after, the same shape client's
// diffRecords builds -- a membership event has exactly two facts that
// can change (roles, employment type), never more, so it is written by
// hand here rather than sharing that package's diffing machinery.
type fromTo struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// membershipDiff is the whole shape a Membership event's diff column
// holds -- the two facts about a Membership that can change, each with
// its before and after. Named rather than left anonymous inside
// RecordMembershipEvent because the reader (ListMembershipHistoryHandler,
// #872) unmarshals the same shape: one declaration means the write side
// cannot rename a key out from under the read side.
//
// An event that moved only one of the two carries the other as a pair of
// empty strings, and sessions_ended (endsessions.go, #473) carries the
// bare "{}" that unmarshals to all four empty -- so an empty string here
// means "this fact did not move", never "this fact became blank". A
// Membership always holds at least one role and exactly one employment
// type, so no real value is ever empty and the two cases cannot collide.
//
// testdb.EndMembership writes the 'removed' shape of this by hand (it
// cannot import this package), so a change here changes it there too.
type membershipDiff struct {
	Roles          fromTo `json:"roles"`
	EmploymentType fromTo `json:"employmentType"`
	// Color is on a color_changed event alone (#4589), where an empty side is
	// the automatic color.
	Color fromTo `json:"color,omitzero"`
}

// rolesLiteralToCSV strips a Postgres array literal's braces, e.g.
// "{owner,doula}" -> "owner,doula", leaving the diff's JSON free of
// Postgres-specific syntax. A MembershipEvent whose roles did not
// change carries "" (no braces at all, see RecordMembershipEvent's
// callers), which passes through unchanged.
func rolesLiteralToCSV(literal string) string {
	if literal == "" {
		return ""
	}
	return strings.Trim(literal, "{}")
}

// RecordMembershipEvent writes one row of a Membership's history. Every
// path that creates or changes a Membership calls it in its own
// transaction, so the record and the change either both land or neither
// does -- CLAUDE.md's audit-trail expectation, answered where the change
// happens rather than by a listener that can miss one.
func RecordMembershipEvent(ctx context.Context, tx *sql.Tx, e MembershipEvent) error {
	diff, err := json.Marshal(membershipDiff{
		Roles:          fromTo{From: rolesLiteralToCSV(e.PreviousRoles), To: rolesLiteralToCSV(e.Roles)},
		EmploymentType: fromTo{From: e.PreviousEmploymentType, To: e.EmploymentType},
	})
	if err != nil {
		// coverage:ignore reason: a struct of plain strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("staffauth: marshal membership event diff: %w", err)
	}

	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  e.PracticeID,
		SubjectKind: activity.SubjectMembership,
		SubjectID:   e.StaffID,
		Action:      string(e.Type),
		Diff:        diff,
		Actor:       activity.StaffActor(e.ActorStaffID),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: record membership event: %w", err)
	}
	return nil
}

// membership is a Membership's two halves in the form the database wants
// them: roles as a practice_role[] literal, employment type as the enum's
// own spelling. parseMembership is the only way to build one, so a
// caller cannot reach the SQL below with an unvalidated role name.
type membership struct {
	roles          []string
	rolesLiteral   string
	employmentType string
}

// parseMembership validates the roles and employment type an invite or a
// membership edit carries -- the same rules on both, because they set the
// same two columns. It writes the 400 itself and returns ok=false, the
// way RequireOwner writes its own 403.
func parseMembership(w http.ResponseWriter, roles []string, employmentType string) (membership, bool) {
	if len(roles) == 0 {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "at least one role is required",
			map[string]string{fieldRoles: MsgRoleNeeded})
		return membership{}, false
	}
	for _, role := range roles {
		if !validRoles[role] {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "unknown role: "+role,
				map[string]string{fieldRoles: MsgUnknownRole})
			return membership{}, false
		}
	}
	if !validEmploymentTypes[employmentType] {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"employmentType must be employee or contractor",
			map[string]string{"employmentType": MsgEmploymentTypeNeeded})
		return membership{}, false
	}
	// Every role here is a known enum member, so this literal is safe to
	// build as text and let Postgres parse and cast -- no driver-level
	// array encoder is needed for a user-defined enum array type.
	return membership{
		roles:          roles,
		rolesLiteral:   "{" + strings.Join(roles, ",") + "}",
		employmentType: employmentType,
	}, true
}

// sameRoles reports whether two role sets hold the same members, ignoring
// order. The order roles arrive in is the caller's, not a fact about the
// Membership, so a reordered but otherwise identical edit must not record
// a change that did not happen.
func sameRoles(a, b []string) bool {
	return slices.Equal(slices.Sorted(slices.Values(a)), slices.Sorted(slices.Values(b)))
}

// UpdateMembershipRequest replaces a Membership's roles and employment
// type together (not a diff) -- the caller sends the state it should hold
// after the call. They arrive on one request because they are edited on
// one form (RA-G2, #261): ADR-0008 makes them the two halves of what a
// person is at a Practice, and splitting them into two round trips only
// invents an intermediate state nobody asked for.
type UpdateMembershipRequest struct {
	Roles          []string `json:"roles"`
	EmploymentType string   `json:"employmentType"`
}

// UpdateMembershipResponse confirms the Membership after the update.
type UpdateMembershipResponse struct {
	StaffID        string   `json:"staffId"`
	Roles          []string `json:"roles"`
	EmploymentType string   `json:"employmentType"`
}

// UpdateMembershipHandler lets an Owner or an Admin edit a Staff
// member's Membership at the same Practice. The change takes effect at
// once, with no grandfathering: ADR-0008 makes employment type the gate
// on ambient reach, and a gate that keeps honoring the old answer is
// not a gate. Both halves of the change are recorded with actor and
// timestamp. Must be mounted behind staffauth.Middleware.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func UpdateMembershipHandler() apierr.Endpoint[UpdateMembershipResponse] {
	return apierr.Bind[UpdateMembershipResponse](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID
		actorStaffID := c.StaffID
		targetStaffID := c.ID("staffId")

		var req UpdateMembershipRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		next, ok := parseMembership(w, req.Roles, req.EmploymentType)
		if !ok {
			return
		}

		previousRoles, previousEmploymentType, ok := lockMembership(w, r, c, targetStaffID, next.roles)
		if !ok {
			return
		}

		// A Practice must keep at least one Owner. Nothing else in the
		// API can grant the role back, so an Owner demoting the last one
		// -- herself, most likely -- would leave a Practice nobody can
		// invite to, edit a Membership at, or buy Credits for.
		lastOwner, err := removesLastOwner(r.Context(), tx, practiceID, targetStaffID, previousRoles, next.roles)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if lastOwner {
			apierr.WriteError(w, "a practice must keep at least one Owner", http.StatusConflict)
			return
		}
		if endsDoulaRole(splitRoles(previousRoles), next.roles) &&
			!requireNoOpenOffer(w, r, c, targetStaffID, actTakeDoulaRole, fieldRoles) {
			return
		}

		if _, err := tx.ExecContext(r.Context(),
			`UPDATE practice_memberships
			    SET roles = $1::practice_role[], employment_type = $2::employment_type
			  WHERE practice_id = $3 AND staff_id = $4`,
			next.rolesLiteral, next.employmentType, practiceID, targetStaffID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if !HoldsAny(NewReader(targetStaffID, next.roles, next.employmentType), OwnerAndAdmin) {
			// Only an Owner or an Admin connects an assistant (ADR-0086).
			if _, err := tx.ExecContext(r.Context(),
				`DELETE FROM assistant_connections WHERE practice_id = $1 AND staff_id = $2`, practiceID, targetStaffID,
			); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		// One event per axis that actually moved, so the history reads as
		// what changed rather than as a list of times someone opened the
		// form. A no-op edit records nothing.
		if !sameRoles(splitRoles(previousRoles), next.roles) {
			if err := RecordMembershipEvent(r.Context(), tx, MembershipEvent{
				PracticeID: practiceID, StaffID: targetStaffID, Type: activity.ActionRolesChanged,
				PreviousRoles: "{" + previousRoles + "}", Roles: next.rolesLiteral,
				ActorStaffID: actorStaffID,
			}); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if previousEmploymentType != next.employmentType {
			if err := RecordMembershipEvent(r.Context(), tx, MembershipEvent{
				PracticeID: practiceID, StaffID: targetStaffID, Type: activity.ActionEmploymentTypeChanged,
				PreviousEmploymentType: previousEmploymentType, EmploymentType: next.employmentType,
				ActorStaffID: actorStaffID,
			}); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		if slices.Contains(next.roles, roleOwner) && !slices.Contains(splitRoles(previousRoles), roleOwner) {
			if err := endVouchedCodes(r.Context(), tx, targetStaffID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		// #615's AC: an edit that adds or drops 'owner' can make the
		// target a sole Owner, or end someone else's sole-Owner status by
		// giving a Practice a second one.
		if err := reconcileOwnersAtPractice(r.Context(), tx, practiceID, targetStaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		updated := UpdateMembershipResponse{StaffID: targetStaffID, Roles: next.roles, EmploymentType: next.employmentType}
		apierr.WriteJSON(w, http.StatusOK, updated)
	}, PathID("staff", "staffId"))).Also(reflect.TypeFor[OpenOfferResponse]())
}

// lockMembership reads staffID's Membership under the roster lock and holds
// it, for a change that gives it nextRoles. It has already answered when
// ok is false: no such Membership, or a caller who may not make the change.
func lockMembership(w http.ResponseWriter, r *http.Request, c Call, staffID string, nextRoles []string) (roles, employmentType string, ok bool) {
	actor, ok := LockRoster(w, r, c)
	if !ok {
		return "", "", false
	}
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT array_to_string(roles, ','), employment_type::text
		   FROM practice_memberships
		  WHERE practice_id = $1 AND staff_id = $2
		  FOR UPDATE`,
		c.PracticeID, staffID,
	).Scan(&roles, &employmentType)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "no membership found for that staff member at this practice", http.StatusNotFound)
		return "", "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", "", false
	}
	return roles, employmentType, requireRosterAuthority(w, actor, splitRoles(roles), nextRoles)
}

// removesLastOwner reports whether applying nextRoles to targetStaffID's
// Membership would leave practiceID with no Owner at all. It is only ever
// true when the target currently holds 'owner', is losing it, and nobody
// else at the Practice holds it.
func removesLastOwner(ctx context.Context, tx *sql.Tx, practiceID, targetStaffID, previousRoles string, nextRoles []string) (bool, error) {
	if !slices.Contains(splitRoles(previousRoles), roleOwner) || slices.Contains(nextRoles, roleOwner) {
		return false, nil
	}
	var otherOwners bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM practice_memberships
			WHERE practice_id = $1 AND staff_id <> $2 AND 'owner' = ANY(roles)
		)`,
		practiceID, targetStaffID,
	).Scan(&otherOwners)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return false, fmt.Errorf("staffauth: count remaining owners: %w", err)
	}
	return !otherOwners, nil
}

// RemoveMembershipHandler ends a Staff member's Membership at the current
// Practice -- the route LV-G8 (#291) found missing, without which a
// roster row nobody wants can never be taken off. The staff row survives:
// a person is not owned by one Practice, and she may hold a Membership
// elsewhere or be invited back here later. What she did while she was
// here (her Visits, her Messages) survives too -- removing a Membership
// ends her reach, it does not unwrite the record.
//
// The removal itself is a delete rather than an ended_at column, so the
// activity row this writes first is the only place who
// removed her and when survives. Must be mounted behind
// staffauth.Middleware.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func RemoveMembershipHandler() apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		targetStaffID := c.ID("staffId")

		roles, employmentType, ok := lockMembership(w, r, c, targetStaffID, nil)
		if !ok {
			return
		}

		// Removing a Membership removes every role on it, so the last-Owner
		// rule applies here for the same reason it applies to an edit.
		lastOwner, err := removesLastOwner(r.Context(), c.Tx, c.PracticeID, targetStaffID, roles, nil)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if lastOwner {
			apierr.WriteError(w, "a practice must keep at least one Owner", http.StatusConflict)
			return
		}
		if !requireNoOpenOffer(w, r, c, targetStaffID, actRemoveMembership, "") {
			return
		}

		// The event goes first: it names the roles and employment type the
		// Membership held, which the next statement destroys.
		if err := RecordMembershipEvent(r.Context(), c.Tx, MembershipEvent{
			PracticeID: c.PracticeID, StaffID: targetStaffID, Type: activity.ActionMembershipRemoved,
			PreviousRoles: "{" + roles + "}", PreviousEmploymentType: employmentType,
			ActorStaffID: c.StaffID,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// Her Membership ending is one of ADR-0008's four triggers for
		// ending an Attachment: she is no longer on any of this Practice's
		// Engagements, and the rows say who removed her ended them.
		if err := attachmentstate.EndForMembership(r.Context(), c.Tx, c.PracticeID, targetStaffID, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`DELETE FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
			c.PracticeID, targetStaffID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// #615's AC: removing an Owner can leave a remaining co-Owner
		// newly sole, and can leave the removed person (an Owner
		// elsewhere) needing reconciliation herself -- run after the
		// DELETE so isSoleOwnerAnywhere no longer sees this Membership.
		if err := reconcileOwnersAtPractice(r.Context(), c.Tx, c.PracticeID, targetStaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.WriteHeader(http.StatusNoContent)
	}, PathID("staff", "staffId"), Confirmed())).Also(reflect.TypeFor[OpenOfferResponse]())
}

// isSoleOwnerAnywhere reports whether staffID currently holds the
// 'owner' role at some Practice with no other Owner.
//
// A question about Membership and nothing else: it reads
// practice_memberships, it knows about roles, and it has no idea what
// its answer is used for. It lived in mfarecovery_savedcodes.go for a
// while because #605 was the first thing to need it -- "Nobody with an
// Owner above her is ever issued these" -- which left a reader chasing
// "who is the last Owner?" starting in a file named for a recovery-code
// feature, and left the three Membership write sites above reaching
// sideways into it.
//
// Computed across every Practice she belongs to, not just one: a person
// who is sole Owner at Practice A and co-Owner at Practice B is still
// the last Owner of A, however B's roster changes. The cross-Practice
// case #605 settled for Owner-vouching applies the same way here, just
// never spelled out by name in the AC because the ticket's examples only
// ever show one Practice.
func isSoleOwnerAnywhere(ctx context.Context, tx *sql.Tx, staffID string) (bool, error) {
	var sole bool
	// staff_is_sole_owner (00106) rather than the NOT EXISTS spelled out
	// here: the "is there another Owner at the same Practice?" half reads
	// rows belonging to other people, which no pre-Practice caller can
	// see. Under practice_memberships_self_visibility that subquery finds
	// nothing and answers "sole" for every Owner alive -- wrong, and
	// silent. The SECURITY DEFINER predicate answers the whole question
	// at once and hands back only the boolean, so a caller like
	// GET /api/staff/session needs no widening of its own.
	err := tx.QueryRowContext(ctx, `SELECT staff_is_sole_owner($1)`, staffID).Scan(&sole)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("staffauth: check sole ownership: %w", err)
	}
	return sole, nil
}
