// Package staffnotice is the Platform Notification (ADR-0009) a Staff
// member gets when another person does something that concerns her at
// one of her Practices (#2267). One outbox, staff_notice_outbox, holds
// every kind; a kind adds a value to staff_notice_kind and a case to
// compose, and nothing else.
package staffnotice

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/familypick"
	"doula-cloud/api/internal/ianazone"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
)

// Kind is what happened, one staff_notice_kind value.
type Kind string

// KindOfferReceived is an Offer made to someone already at the Practice.
// Its subject is the engagement_offers row.
const KindOfferReceived Kind = "offer_received"

// KindOfferClosed is another Doula being booked for work this person was
// offered or had said they were available for (#4289). Its subject is the
// engagement_offers row.
const KindOfferClosed Kind = "offer_closed"

// KindPutOnEngagement is someone else putting her on an Engagement
// (#2403). Its subject is the engagements row.
const KindPutOnEngagement Kind = "put_on_engagement"

// KindTakenOffEngagement is someone else taking her off an Engagement
// (#2596). Its subject is the engagements row.
const KindTakenOffEngagement Kind = "taken_off_engagement"

// KindVisitReassignedTo and KindVisitReassignedFrom are someone else
// moving a Visit onto her, or off her (#2436). Each subject is the visits
// row.
const (
	KindVisitReassignedTo   Kind = "visit_reassigned_to"
	KindVisitReassignedFrom Kind = "visit_reassigned_from"
)

// KindVoidRequested is a Doula asking for a Contract to be voided, told to
// each Owner and Admin (#2953). KindVoidDeclined and KindVoidGranted are the
// answer, told to the Doula who asked. Each subject is the
// contract_void_requests row.
const (
	KindVoidRequested Kind = "void_requested"
	KindVoidDeclined  Kind = "void_declined"
	KindVoidGranted   Kind = "void_granted"
)

// KindSuperbillIssued is a Superbill naming her on a line being issued
// (#3396). Its subject is the superbills row.
const KindSuperbillIssued Kind = "superbill_issued"

// KindEnrollmentTaskAssigned is a clearinghouse enrollment task landing on
// her (#3470): a form to sign and upload. Its subject is the
// payer_enrollment_tasks row.
const KindEnrollmentTaskAssigned Kind = "enrollment_task_assigned"

// KindBillingDateDue is a date the law sets coming due in 60 or 14 days
// (#3471): a Certification Statement's renewal, or a Program enrollment's
// revalidation. Its subject is the practice_memberships row for the first
// and the program_enrollments row for the second.
const KindBillingDateDue Kind = "billing_date_due"

// KindVisitRequested is a Client asking for a Visit (#3685, ADR-0079), told to
// the Doulas holding a granted Attachment on the Engagement or, with none,
// to each Owner and Admin. Its subject is the visit_requests row.
const KindVisitRequested Kind = "visit_requested"

// KindFamilyPickWaiting is the family picking a Doula, or the Doula they
// picked dropping out (#4367), told to each Owner and Admin. Its subject is
// the family_picks row, and which of the two the mail says is read as it is
// sent.
const KindFamilyPickWaiting Kind = "family_pick_waiting"

// FamilyPickHold is how long a KindFamilyPickWaiting notice waits before it is
// due. A family that changes its mind, or picks again when a Doula drops out,
// does so within a few minutes, and each change in that time finds the first
// one's row pending and adds none. A later change does not start the wait
// again: with the drain's own five minutes, a pick is mailed within ten.
const FamilyPickHold = 5 * time.Minute

// KindCantDoAsked is a Doula saying "I can't do this one" (#4358), told to
// each Owner and Admin. KindCantDoKeptOn is the answer that keeps the Doula
// on, told to the Doula; the answer that removes the Doula is
// KindTakenOffEngagement. Each subject is the cant_do_requests row.
const (
	KindCantDoAsked  Kind = "cant_do_asked"
	KindCantDoKeptOn Kind = "cant_do_kept_on"
)

// KindContractSigned is a Client signing a Contract (#4047), told to the
// person who sent it, or to each Owner and Admin when that person has left the
// Practice or can no longer open it. Its subject is the contracts row.
const KindContractSigned Kind = "contract_signed"

// Notice is one person to tell about one record.
type Notice struct {
	PracticeID       string
	RecipientStaffID string
	Kind             Kind
	SubjectID        string
	TriggeredBy      string
	// VisitIDs is every Visit a KindVisitReassignedTo notice covers, when
	// they were added together (#4051). The mail is then about the soonest
	// that is still the recipient's and still to come.
	VisitIDs []string
}

// Queue writes a pending row for n in tx, the transaction that made the
// change it reports, so the notice survives exactly when the change does.
// A second Queue for the same person and record while one is pending
// writes nothing.
func Queue(ctx context.Context, tx *sql.Tx, n Notice) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO staff_notice_outbox
		     (practice_id, recipient_staff_id, kind, subject_id, triggered_by_staff_id, next_attempt_at, created_at, visit_ids)
		 VALUES ($1, $2, $3::staff_notice_kind, $4, NULLIF($5, '')::uuid, $6, $6, $7::uuid[])
		 ON CONFLICT (kind, subject_id, recipient_staff_id) WHERE status = 'pending' DO NOTHING`,
		n.PracticeID, n.RecipientStaffID, string(n.Kind), n.SubjectID, n.TriggeredBy, now, n.VisitIDs,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffnotice: queue: %w", err)
	}
	return nil
}

// QueueFamilyPick tells each Owner and Admin of practiceID about familyPickID,
// except actorStaffID when the act was theirs. A family's own act has no Staff
// actor, and is empty.
func QueueFamilyPick(ctx context.Context, tx *sql.Tx, practiceID, familyPickID, actorStaffID string) error {
	return queueToOwnersAndAdmins(ctx, tx, practiceID, KindFamilyPickWaiting, familyPickID, actorStaffID, FamilyPickHold)
}

// QueueCantDo tells each Owner and Admin of practiceID, except the Doula who
// asked, that the can't-do request requestID waits.
func QueueCantDo(ctx context.Context, tx *sql.Tx, practiceID, requestID, askerStaffID string) error {
	return queueToOwnersAndAdmins(ctx, tx, practiceID, KindCantDoAsked, requestID, askerStaffID, 0)
}

// QueueContractSigned tells whoever sent contractID that its Client signed it,
// or each Owner and Admin when the sender has left the Practice or is a
// contractor taken off the Engagement, the rule requireMayOpen keeps.
func QueueContractSigned(ctx context.Context, tx *sql.Tx, practiceID, contractID string) error {
	if _, err := tx.ExecContext(ctx,
		`WITH members AS (
		     SELECT pm.staff_id, pm.employment_type, pm.roles && ARRAY['owner', 'admin']::practice_role[] AS runs_it
		       FROM practice_memberships pm WHERE pm.practice_id = $1
		 ), sender AS (
		     SELECT m.staff_id FROM contracts c JOIN members m ON m.staff_id = c.sent_by
		      WHERE c.id = $3
		        AND (m.employment_type <> 'contractor' OR m.runs_it
		             OR EXISTS (SELECT 1 FROM engagement_attachments ea
		                         WHERE ea.engagement_id = c.engagement_id AND ea.staff_id = m.staff_id AND ea.state = 'granted'))
		 )
		 INSERT INTO staff_notice_outbox (practice_id, recipient_staff_id, kind, subject_id, next_attempt_at, created_at)
		 SELECT $1, told.staff_id, $2::staff_notice_kind, $3, $4, $4
		   FROM (SELECT staff_id FROM sender
		         UNION
		         SELECT staff_id FROM members WHERE runs_it AND NOT EXISTS (SELECT 1 FROM sender)) AS told
		 ON CONFLICT (kind, subject_id, recipient_staff_id) WHERE status = 'pending' DO NOTHING`,
		practiceID, string(KindContractSigned), contractID, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffnotice: queue contract signed: %w", err)
	}
	return nil
}

func queueToOwnersAndAdmins(ctx context.Context, tx *sql.Tx, practiceID string, kind Kind, subjectID, actorStaffID string, hold time.Duration) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO staff_notice_outbox
		     (practice_id, recipient_staff_id, kind, subject_id, triggered_by_staff_id, next_attempt_at, created_at)
		 SELECT pm.practice_id, pm.staff_id, $2::staff_notice_kind, $3, NULLIF($4, '')::uuid, $5, $6
		   FROM practice_memberships pm
		  WHERE pm.practice_id = $1 AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
		    AND pm.staff_id IS DISTINCT FROM NULLIF($4, '')::uuid
		 ON CONFLICT (kind, subject_id, recipient_staff_id) WHERE status = 'pending' DO NOTHING`,
		practiceID, string(kind), subjectID, actorStaffID, now.Add(hold), now,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffnotice: queue to owners and admins: %w", err)
	}
	return nil
}

// Worker sends due staff_notice_outbox rows through outbox.MailWorker.
type Worker = outbox.MailWorker[pendingRow]

// NewWorker builds the Staff-notice worker around mailer.
func NewWorker(mailer outbox.Mailer) Worker {
	return Worker{
		Mailer:     mailer,
		Table:      "staff_notice_outbox",
		ClaimQuery: claimQuery,
		Scan:       scanRow,
		Compose:    compose(mailer),
	}
}

type pendingRow struct {
	id           string
	practiceID   string
	recipientID  string
	kind         Kind
	subjectID    string
	address      string
	isMember     bool
	isContractor bool
	timezone     string
	isVisitSet   bool
	isOwnerAdmin bool
}

const claimQuery = `SELECT o.id, o.attempt_count, o.id, o.practice_id, o.recipient_staff_id, o.kind::text, o.subject_id, s.email,
	        EXISTS (SELECT 1 FROM practice_memberships pm
	                 WHERE pm.practice_id = o.practice_id AND pm.staff_id = o.recipient_staff_id),
	        p.timezone,
	        EXISTS (SELECT 1 FROM practice_memberships pm
	                 WHERE pm.practice_id = o.practice_id AND pm.staff_id = o.recipient_staff_id
	                   AND pm.employment_type = 'contractor' AND NOT ('owner' = ANY(pm.roles) OR 'admin' = ANY(pm.roles))),
	        o.visit_ids IS NOT NULL,
	        EXISTS (SELECT 1 FROM practice_memberships pm
	                 WHERE pm.practice_id = o.practice_id AND pm.staff_id = o.recipient_staff_id
	                   AND ('owner' = ANY(pm.roles) OR 'admin' = ANY(pm.roles)))
	   FROM staff_notice_outbox o
	   JOIN staff s ON s.id = o.recipient_staff_id
	   JOIN practices p ON p.id = o.practice_id
	  WHERE ` + outbox.ClaimDueAliasO + `
	  ORDER BY o.next_attempt_at
	  LIMIT $1
	  FOR UPDATE OF o SKIP LOCKED`

func scanRow(rows *sql.Rows) (outbox.RowMeta, pendingRow, error) {
	var meta outbox.RowMeta
	var p pendingRow
	var kind string
	if err := rows.Scan(&meta.ID, &meta.AttemptCount, &p.id, &p.practiceID, &p.recipientID, &kind, &p.subjectID,
		&p.address, &p.isMember, &p.timezone, &p.isContractor, &p.isVisitSet, &p.isOwnerAdmin); err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("staffnotice: scan outbox row: %w", err)
	}
	p.kind = Kind(kind)
	return meta, p, nil
}

// compose rechecks the row at send time: a person who has left the
// Practice, or a record already resolved, is marked skipped with
// nothing mailed. The address it goes to is written on the row before the send,
// so the row says whom it reached; a retry overwrites it.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		if !p.isMember {
			return "", "", "", outbox.ErrAlreadyDone
		}
		var subject, text string
		switch p.kind {
		case KindOfferReceived:
			expiresAt, open, err := openOffer(ctx, tx, p.subjectID, now)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if !open {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/offers"
			expires, err := inZone(expiresAt, p.timezone)
			if err != nil {
				// coverage:ignore reason: a stored zone that will not load, not exercised by unit tests
				return "", "", "", err
			}
			subject, text = offerReceivedSubject, offerReceivedText(link, expires)
		case KindOfferClosed:
			subject, text = offerClosedSubject, offerClosedText(mailer.AppBaseURL+"/practices/"+p.practiceID+"/offers")
		case KindPutOnEngagement:
			on, err := stillOn(ctx, tx, p.subjectID, p.recipientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if !on {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + p.subjectID
			subject, text = putOnEngagementSubject, putOnEngagementText(link)
		case KindOnCall:
			engagementID, isPutOn, err := onCallNews(ctx, tx, p.id, now)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if engagementID == "" {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + engagementID + "#on-call"
			subject, text = onCallDaysSubject, onCallDaysText(link)
			if isPutOn {
				subject, text = putOnCallSubject, putOnCallText(link)
			}
		case KindTakenOffEngagement:
			on, err := stillOn(ctx, tx, p.subjectID, p.recipientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if on {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + p.subjectID
			subject, text = takenOffEngagementSubject, takenOffEngagementText(link, p.isContractor)
		case KindVisitReassignedTo, KindVisitReassignedFrom:
			if p.isVisitSet {
				engagementID, visitID, err := soonestOfSet(ctx, tx, p.id, p.recipientID, now)
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return "", "", "", err
				}
				if visitID == "" {
					return "", "", "", outbox.ErrAlreadyDone
				}
				link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + engagementID + "#visit-" + visitID
				subject, text = visitReassignedToSubject, visitReassignedToText(link)
				break
			}
			engagementID, isHers, err := visitHolder(ctx, tx, p.subjectID, p.recipientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if engagementID == "" || isHers != (p.kind == KindVisitReassignedTo) {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + engagementID
			if p.kind == KindVisitReassignedTo {
				subject, text = visitReassignedToSubject, visitReassignedToText(link)
			} else {
				isEnded := false
				if p.isContractor {
					on, err := stillOn(ctx, tx, engagementID, p.recipientID)
					if err != nil {
						// coverage:ignore reason: DB query failure, not exercised by unit tests
						return "", "", "", err
					}
					isEnded = !on
				}
				subject, text = visitReassignedFromSubject, visitReassignedFromText(link, isEnded)
			}
		case KindVoidRequested, KindVoidDeclined, KindVoidGranted:
			engagementID, status, err := voidRequestState(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			void := voidCopies[p.kind]
			if engagementID == "" || status != void.status {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link, err := p.openableLink(ctx, tx, mailer.AppBaseURL, engagementID, "#void-request-"+p.subjectID)
			if err != nil {
				return "", "", "", err
			}
			subject, text = void.subject, voidText(void.sentence, link)
		case KindCantDoAsked, KindCantDoKeptOn:
			engagementID, doulaID, status, err := cantDoState(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			isAsked := p.kind == KindCantDoAsked
			isStale := status != "open" || !p.isOwnerAdmin
			if !isAsked {
				on, err := stillOn(ctx, tx, engagementID, doulaID)
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return "", "", "", err
				}
				isStale = status != "kept_on" || !on
			}
			if isStale {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + engagementID
			subject, text = cantDoKeptOnSubject, cantDoKeptOnText(link)
			if isAsked {
				subject, text = cantDoAskedSubject, cantDoAskedText(link)
			}
		case KindContractSigned:
			// jscpd:ignore-start -- each kind's arm reads its subject, then builds its link, in the same order
			engagementID, err := signedContractEngagement(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if engagementID == "" {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link, err := p.openableLink(ctx, tx, mailer.AppBaseURL, engagementID, "#contract-"+p.subjectID)
			if err != nil {
				return "", "", "", err
			}
			subject, text = contractSignedSubject, contractSignedText(link)
			// jscpd:ignore-end
		case KindSuperbillIssued:
			engagementID, err := issuedSuperbillEngagement(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if engagementID == "" {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link, err := p.openableLink(ctx, tx, mailer.AppBaseURL, engagementID, "")
			if err != nil {
				return "", "", "", err
			}
			subject, text = superbillIssuedSubject, superbillIssuedText(link)
		case KindEnrollmentTaskAssigned:
			open, err := enrollmentTaskStillHers(ctx, tx, p.subjectID, p.recipientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if !open {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/enrollment-tasks/" + p.subjectID
			subject, text = enrollmentTaskAssignedSubject, enrollmentTaskAssignedText(link)
		case KindVisitRequested:
			// jscpd:ignore-start -- each kind's arm reads its subject, then builds its link, in the same order
			engagementID, err := waitingVisitRequestEngagement(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if engagementID == "" {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link, err := p.openableLink(ctx, tx, mailer.AppBaseURL, engagementID, "")
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			subject, text = visitRequestedSubject, visitRequestedText(link)
			// jscpd:ignore-end
		case KindBillingDateDue:
			path, err := billingDatePath(ctx, tx, p.subjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", err
			}
			if path == "" {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + path
			subject, text = billingDateDueSubject, billingDateDueText(link)
		case KindFamilyPickWaiting:
			news, ok, err := familypick.NewsOf(ctx, tx, p.subjectID, now)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", fmt.Errorf("staffnotice: read family pick: %w", err)
			}
			if !ok || !p.isOwnerAdmin || news.DroppedBy == p.recipientID {
				return "", "", "", outbox.ErrAlreadyDone
			}
			link := mailer.AppBaseURL + "/practices/" + p.practiceID + "/engagements/" + news.EngagementID + "#offers"
			subject, text = familyPickedSubject, familyPickedText(link)
			if news.DroppedBy != "" {
				subject, text = familyPickLostSubject, familyPickLostText(link)
			}
		default:
			// coverage:ignore reason: staff_notice_kind admits no value without a case here
			return "", "", "", &outbox.DeadLetterError{Reason: "unknown staff notice kind " + string(p.kind)}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE staff_notice_outbox SET sent_to_address = $2 WHERE id = $1`, p.id, p.address,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("staffnotice: record address: %w", err)
		}
		return p.address, subject, text, nil
	}
}

// openOffer reports whether the Offer is still open at now, and when it
// expires. Read through 00041's engagement_offers notification-worker
// policy. "Open" is offer_open_at (00174), the one definition offer's
// lifecycle declares; this package cannot import offer, which imports it.
func openOffer(ctx context.Context, tx *sql.Tx, offerID string, now time.Time) (time.Time, bool, error) {
	var open bool
	var expiresAt time.Time
	err := tx.QueryRowContext(ctx,
		`SELECT offer_open_at(state, expires_at, $2), expires_at FROM engagement_offers WHERE id = $1`, offerID, now,
	).Scan(&open, &expiresAt)
	if err == sql.ErrNoRows {
		return time.Time{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return time.Time{}, false, fmt.Errorf("staffnotice: read offer: %w", err)
	}
	return expiresAt, open, nil
}

// stillOn reports whether staffID still holds an open, granted
// Attachment on engagementID. Read through 00139's
// engagement_attachments notification-worker policy.
func stillOn(ctx context.Context, tx *sql.Tx, engagementID, staffID string) (bool, error) {
	var on bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM engagement_attachments
		                 WHERE engagement_id = $1 AND staff_id = $2
		                   AND state = 'granted')`,
		engagementID, staffID,
	).Scan(&on); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("staffnotice: read attachment: %w", err)
	}
	return on, nil
}

// visitHolder reports the Engagement visitID is on, and whether staffID
// is the one doing it now, or no Engagement when the Visit is gone. Read
// through 00142's visits notification-worker policy.
func visitHolder(ctx context.Context, tx *sql.Tx, visitID, staffID string) (string, bool, error) {
	var engagementID, holder string
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id, staff_id FROM visits WHERE id = $1`, visitID,
	).Scan(&engagementID, &holder)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, fmt.Errorf("staffnotice: read visit: %w", err)
	}
	return engagementID, holder == staffID, nil
}

// soonestOfSet reports the soonest Visit of noticeID's set that is staffID's
// and not over at now, and the Engagement it is on, or neither when none is
// left. Read through the same policy as visitHolder.
func soonestOfSet(ctx context.Context, tx *sql.Tx, noticeID, staffID string, now time.Time) (engagementID, visitID string, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT v.engagement_id, v.id FROM staff_notice_outbox o
		   JOIN visits v ON v.id = ANY(o.visit_ids)
		  WHERE o.id = $1 AND v.staff_id = $2 AND COALESCE(v.scheduled_end_at, v.scheduled_at) > $3
		  ORDER BY v.scheduled_at, v.id LIMIT 1`, noticeID, staffID, now,
	).Scan(&engagementID, &visitID)
	if err == sql.ErrNoRows {
		return "", "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", fmt.Errorf("staffnotice: read soonest visit: %w", err)
	}
	return engagementID, visitID, nil
}

// voidRequestState reports the Engagement a void request is on and how it
// stands, or no Engagement when it is gone. Read through
// contract_void_requests' notification-worker policy (00179).
func voidRequestState(ctx context.Context, tx *sql.Tx, requestID string) (string, string, error) {
	var engagementID, status string
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id, status::text FROM contract_void_requests WHERE id = $1`, requestID,
	).Scan(&engagementID, &status)
	if err == sql.ErrNoRows {
		return "", "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", fmt.Errorf("staffnotice: read void request: %w", err)
	}
	return engagementID, status, nil
}

// cantDoState reports the Engagement and Doula of a can't-do request and how
// it stands, all empty when it is gone. Read through cant_do_requests'
// notification-worker policy.
func cantDoState(ctx context.Context, tx *sql.Tx, requestID string) (engagementID, doulaID, status string, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT engagement_id, staff_id, status::text FROM cant_do_requests WHERE id = $1`, requestID,
	).Scan(&engagementID, &doulaID, &status)
	if err == sql.ErrNoRows {
		return "", "", "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", "", "", fmt.Errorf("staffnotice: read can't-do request: %w", err)
	}
	return engagementID, doulaID, status, nil
}

// openableLink is the link to the Engagement's page, or outbox.ErrAlreadyDone
// when she can no longer open it.
func (p pendingRow) openableLink(ctx context.Context, tx *sql.Tx, baseURL, engagementID, fragment string) (string, error) {
	if err := p.requireMayOpen(ctx, tx, engagementID); err != nil {
		return "", err
	}
	return baseURL + "/practices/" + p.practiceID + "/engagements/" + engagementID + fragment, nil
}

// requireMayOpen rechecks, at send time, that the recipient can still
// open the Engagement: an employee, Owner or Admin always can, and a
// contractor who is neither only while she holds a granted Attachment.
// It returns outbox.ErrAlreadyDone when she cannot.
func (p pendingRow) requireMayOpen(ctx context.Context, tx *sql.Tx, engagementID string) error {
	if !p.isContractor {
		return nil
	}
	on, err := stillOn(ctx, tx, engagementID, p.recipientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if !on {
		return outbox.ErrAlreadyDone
	}
	return nil
}

// issuedSuperbillEngagement reports the Engagement an issued Superbill is
// on, or no Engagement once it is voided or gone. Read through
// superbills' notification-worker policy (00202).
func issuedSuperbillEngagement(ctx context.Context, tx *sql.Tx, superbillID string) (string, error) {
	var engagementID string
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id FROM superbills WHERE id = $1 AND status = 'issued'`, superbillID,
	).Scan(&engagementID)
	if err == sql.ErrNoRows {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("staffnotice: read superbill: %w", err)
	}
	return engagementID, nil
}

// signedContractEngagement reports the Engagement a signed Contract is on, or
// no Engagement once it is voided or gone. Read through contracts'
// notification-worker policy (00182).
func signedContractEngagement(ctx context.Context, tx *sql.Tx, contractID string) (string, error) {
	var engagementID string
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id FROM contracts WHERE id = $1 AND status = 'signed'`, contractID,
	).Scan(&engagementID)
	if err == sql.ErrNoRows {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("staffnotice: read contract: %w", err)
	}
	return engagementID, nil
}

// waitingVisitRequestEngagement reports the Engagement a Visit Request is
// on while it still waits, or no Engagement once it is answered, closed or
// canceled. Read through visit_requests' notification-worker policy (00271).
func waitingVisitRequestEngagement(ctx context.Context, tx *sql.Tx, requestID string) (string, error) {
	var engagementID string
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id FROM visit_requests WHERE id = $1 AND state = 'waiting'`, requestID,
	).Scan(&engagementID)
	if err == sql.ErrNoRows {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("staffnotice: read visit request: %w", err)
	}
	return engagementID, nil
}

// enrollmentTaskStillHers reports whether the task is still open and still
// assigned to staffID. Read through payer_enrollment_tasks'
// notification-worker policy (00237).
func enrollmentTaskStillHers(ctx context.Context, tx *sql.Tx, taskID, staffID string) (bool, error) {
	var open bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM payer_enrollment_tasks WHERE id = $1 AND assigned_to = $2 AND NOT complete)`,
		taskID, staffID,
	).Scan(&open); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("staffnotice: read enrollment task: %w", err)
	}
	return open, nil
}

// billingDatePath is the page under the Practice where the date subjectID
// names is kept, empty once the date is gone: a doula's Program enrollments for
// a Membership's Certification Statement or a not-ended Program enrollment's
// revalidation, and Claims in Settings for the group's own statement, whose
// subject is the Practice. Read through the notification-worker policies.
func billingDatePath(ctx context.Context, tx *sql.Tx, subjectID string) (string, error) {
	var path string
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE('/staff/' || staff_id || '/program-enrollments', '/settings/billing-setup')
		   FROM certification_statements_due WHERE subject_id = $1
		 UNION ALL
		 SELECT '/staff/' || pm.staff_id || '/program-enrollments' FROM program_enrollments pe
		   JOIN practice_memberships pm ON pm.id = pe.membership_id
		  WHERE pe.id = $1 AND pe.revalidation_due IS NOT NULL AND pe.status <> 'ended'
		 LIMIT 1`, subjectID,
	).Scan(&path)
	if err == sql.ErrNoRows {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("staffnotice: read billing date: %w", err)
	}
	return path, nil
}

// inZone is t in the Practice's own zone (ADR-0036).
func inZone(t time.Time, zone string) (time.Time, error) {
	loc, err := ianazone.Parse(zone)
	if err != nil {
		return time.Time{}, fmt.Errorf("staffnotice: load practice zone: %w", err)
	}
	return t.In(loc), nil //nolint:forbidigo // the email prints the clock time the Offer expires
}
