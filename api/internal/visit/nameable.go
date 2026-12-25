package visit

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/attachmentstate"
	"doula-cloud/api/internal/staffauth"
)

// NameableReason is why a Staff member cannot be named on a Visit at one
// Engagement, as a stable machine-readable token. The screen turns each
// into words of its own (app/src/lib/staff.ts): no English crosses this
// boundary, so the wording can change without the contract changing
// (docs/api-design.md section 2).
type NameableReason string

// The reasons.
const (
	// ReasonNotAtPractice: she holds no Membership at this Practice at all.
	ReasonNotAtPractice NameableReason = "not_at_practice"
	// ReasonNotADoula: she is a Staff member here, but her Membership does
	// not carry the Doula role.
	ReasonNotADoula NameableReason = "not_a_doula"
	// ReasonContractorWithoutAcceptedOffer: she is a contractor who holds
	// neither Owner nor Admin, who has never held a granted attachment to
	// this Engagement. GLOSSARY.md's Attachment entry: that contractor is
	// put on a birth by her own acceptance of an Offer and by nothing else,
	// so sending her one is what changes this.
	ReasonContractorWithoutAcceptedOffer NameableReason = "contractor_without_accepted_offer"
	// ReasonContractorRemoved: the same contractor, who was on this
	// Engagement until the Practice removed her (#4524). A new Offer,
	// accepted, is what changes it.
	ReasonContractorRemoved NameableReason = "contractor_removed"
	// ReasonContractorWorkEnded: the same contractor, whose granted
	// attachment ended any other way: the Engagement completed and was
	// reopened, or her Membership ended and she came back.
	ReasonContractorWorkEnded NameableReason = "contractor_work_ended"
)

// standing is what one Staff member's granted attachments to one
// Engagement say about her: she is on it, or she was and it ended, or
// (the zero value) she never was. An accrued attachment is a record of
// work, never a key (#228), so it says nothing here.
type standing struct {
	attached bool
	// ending is why the latest one ended; empty on a row older than the
	// column.
	ending attachmentstate.Ending
	// endedOn is the Practice's day it ended, YYYY-MM-DD; empty unless one
	// has ended and none is open.
	endedOn string
}

// decideNameable is the whole rule for whether a *named* Staff member may
// be put on a Visit at one Engagement, in one place: she is a person the
// attachment rule admits, or the one thing in her way is that she is a
// contractor who holds neither Owner nor Admin and she already holds the
// attachment her own acceptance of an Offer opened. The empty string
// means she may be named.
//
// Who is attached without an Offer is not decided here. That is
// attachment.Membership.WhyNotAttachable, the rule the Engagement Request
// and "Put me on this Engagement" read too, so a Doula who holds Owner or
// Admin is nameable under each Employment type (#1625). What this
// function adds is the Visit's own exception: a person who has agreed
// already may be handed a Visit.
//
// This is the single copy. decideEligible (roles.go) calls it on
// the write and turns each reason into the refusal it has always written;
// AssigneesHandler below calls it on the read and hands each reason
// to the screen. The two gather the same facts differently -- the write
// asks about one person it was given, the read asks about a whole roster
// in two set queries -- but neither owns a second copy of the decision, so
// a picker cannot offer a name the write will refuse.
//
// Deliberately not given the caller's own identity: naming yourself is a
// different act with a different rule (see resolveAssignee in roles.go, and
// listVisitAssignees below).
func decideNameable(m attachment.Membership, on standing) NameableReason {
	switch m.WhyNotAttachable() {
	case attachment.NotAtPractice:
		return ReasonNotAtPractice
	case attachment.NotADoula:
		return ReasonNotADoula
	case attachment.IsContractor:
		switch {
		case on.attached:
			return ""
		case on.endedOn == "":
			return ReasonContractorWithoutAcceptedOffer
		case on.ending == attachmentstate.TakenOff:
			return ReasonContractorRemoved
		default:
			return ReasonContractorWorkEnded
		}
	case attachment.Attachable:
		// Nothing is in her way. Named so the switch is whole.
	}
	return ""
}

// refusalMessage is the sentence the write answers each reason with.
func refusalMessage(reason NameableReason) string {
	return refusalMessages[reason]
}

var refusalMessages = map[NameableReason]string{
	ReasonNotAtPractice:                  "staff member not found at this practice",
	ReasonNotADoula:                      "staff member does not hold the Doula role at this practice",
	ReasonContractorWithoutAcceptedOffer: "This Doula has no accepted Offer for this care. Select another Doula, or choose this one once an Offer is accepted.",
	ReasonContractorRemoved:              "This Doula was removed from this care. Select another Doula, or choose this one once a new Offer is accepted.",
	ReasonContractorWorkEnded:            "This Doula's work here has ended. Select another Doula, or choose this one once a new Offer is accepted.",
}

// Assignee is one row of the Visit pickers on the Engagement page:
// who she is, what she is called, what she is to the business, and
// whether she may be named on a Visit at *this* Engagement now.
//
// Nobody is filtered out. A contractor who has not accepted an Offer is
// precisely the person an Admin is trying to get onto the birth, and
// dropping her name would read as "she is not on the roster" -- so she
// comes back named, marked, and with the reason the screen turns into the
// act that changes it (#911).
type Assignee struct {
	StaffID        string                   `json:"staffId"`
	Name           string                   `json:"name"`
	EmploymentType staffauth.EmploymentType `json:"employmentType"`
	Nameable       bool                     `json:"nameable"`
	Reason         NameableReason           `json:"reason,omitempty"`
	// EndedOn is the Practice's day, YYYY-MM-DD, her work on this
	// Engagement ended: set with ReasonContractorRemoved and
	// ReasonContractorWorkEnded only.
	EndedOn string `json:"endedOn,omitempty"`
}

// AssigneesResponse is a bounded list, so it carries no cursor: a
// Practice's Doula roster is the same bounded set the Staff roster read
// returns in full (docs/api-design.md section 4 asks for a cursor on the
// collections that grow, and this one does not).
type AssigneesResponse struct {
	Items []Assignee `json:"items"`
}

// AssigneesHandler answers "who may be named on a Visit at this
// Engagement" -- the question the two Visit pickers could not ask before
// (#911). The pickers were drawn off the Practice-wide roster, which is
// Practice-scoped and so cannot know anything about one Engagement; the
// write applies a second, Engagement-scoped rule, so an Owner or Admin
// could pick a listed name and be refused for picking it.
//
// Owner/Admin, matching the audience of the roster read the pickers used
// before it (ADR-0006, ADR-0008): naming a colleague is scheduling, and a
// plain Doula has no roster to pick one from. Must be mounted behind
// staffauth.Middleware.
//
// A read surface only -- nothing here changes state, so there is nothing
// for the audit trail to record. It is drawing only, too: the BFF refuses
// the same write whatever this answered (decideEligible), which
// is why both halves compute the answer from decideNameable rather than
// from two independent queries.
func AssigneesHandler() apierr.Endpoint[AssigneesResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[AssigneesResponse], r *http.Request, c staffauth.Call) {
		list, err := listVisitAssignees(r.Context(), c.Tx, c.PracticeID, c.EngagementID, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, AssigneesResponse{Items: list})
	}, staffauth.Engagement())
}

// doulaRosterQuery reads the Practice's Doulas, by name. Ordered so the
// picker's own order is decided here rather than by whatever order the
// heap gave back; s.id breaks the tie, because two Doulas at one agency
// can share a name. The Owner-or-Admin fact is the third thing the
// attachment rule reads of a Member who holds the Doula role.
const doulaRosterQuery = `SELECT s.id, s.name, m.employment_type::text, ` + attachment.OwnerOrAdminSQL + `
	  FROM practice_memberships m
	  JOIN staff s ON s.id = m.staff_id
	 WHERE m.practice_id = $1 AND $2 = ANY(m.roles)
	 ORDER BY s.last_name, s.first_name, s.id`

// standingsQuery reads the standing of everybody who has held a granted
// attachment to one Engagement: the open one where there is one, else the
// one that ended last. The write and the read both use it, so they cannot
// drift apart, and one set query answers a whole roster.
const standingsQuery = `SELECT DISTINCT ON (ea.staff_id)
	       ea.staff_id, ea.state = 'granted', COALESCE(ea.ended_reason::text, ''),
	       COALESCE(to_char(ea.ended_at AT TIME ZONE p.timezone, 'YYYY-MM-DD'), '')
	  FROM engagement_attachments ea
	  JOIN engagements e ON e.id = ea.engagement_id
	  JOIN practices p ON p.id = e.practice_id
	 WHERE ea.engagement_id = $1 AND ea.origin = 'granted'
	 ORDER BY ea.staff_id, (ea.state = 'granted') DESC, ea.ended_at DESC`

// listVisitAssignees builds the answer: every Doula at the Practice, each
// marked with whether she may be named on this Engagement.
//
// The caller's own row is answered by the rule that actually applies to
// her, which is not the named-colleague rule. resolveAssignee (roles.go)
// takes the self path whenever the requested id equals the caller's, and
// decideEligible never runs on it. Nameable-as-self is "she
// holds the Doula role", which the roster query above has already
// established for every row it returned. Since #1625 the named-colleague
// rule gives a caller of this read the same answer, because she holds
// Owner or Admin and so is no contractor that the attachment rule
// refuses. Her row still takes the self rule by name, so the read agrees
// with the write whoever the route's gate admits.
func listVisitAssignees(
	ctx context.Context,
	tx *sql.Tx,
	practiceID, engagementID, callerStaffID string,
) ([]Assignee, error) {
	standings, err := readStandings(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}

	rows, err := tx.QueryContext(ctx, doulaRosterQuery, practiceID, doulaRole)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: list doula roster: %w", err)
	}
	defer func() { _ = rows.Close() }()

	list := []Assignee{}
	for rows.Next() {
		var row Assignee
		var isOwnerOrAdmin bool
		if err := rows.Scan(&row.StaffID, &row.Name, &row.EmploymentType, &isOwnerOrAdmin); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visit: scan doula roster row: %w", err)
		}
		if row.StaffID == callerStaffID {
			row.Nameable = true
		} else {
			// Every row the query returns is a Member who holds the Doula
			// role.
			member := attachment.Membership{Exists: true, IsDoula: true, IsOwnerOrAdmin: isOwnerOrAdmin, EmploymentType: string(row.EmploymentType)}
			on := standings[row.StaffID]
			row.Reason = decideNameable(member, on)
			row.Nameable = row.Reason == ""
			if row.Reason == ReasonContractorRemoved || row.Reason == ReasonContractorWorkEnded {
				row.EndedOn = on.endedOn
			}
		}
		list = append(list, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: iterate doula roster rows: %w", err)
	}
	return list, nil
}

// readStandings is standingsQuery, by staff id. A person with no entry has
// never been on this Engagement.
func readStandings(ctx context.Context, tx *sql.Tx, engagementID string) (map[string]standing, error) {
	rows, err := tx.QueryContext(ctx, standingsQuery, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: list attachment standings: %w", err)
	}
	defer func() { _ = rows.Close() }()

	standings := map[string]standing{}
	for rows.Next() {
		var staffID string
		var on standing
		if err := rows.Scan(&staffID, &on.attached, &on.ending, &on.endedOn); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visit: scan attachment standing row: %w", err)
		}
		standings[staffID] = on
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: iterate attachment standing rows: %w", err)
	}
	return standings, nil
}
