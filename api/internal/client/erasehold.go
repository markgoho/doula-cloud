package client

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/claimwaiting"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

// The wording the Client is told where fields are held, fixed by ADR-0031's
// amendments (#1094, #4006). The day can move later, so the first form gives
// it as the earliest. The second is for a hold whose end is not known yet.
const (
	heldNoticeDated = "Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file until at least %s. That date gets later if a claim is sent again or paid after today. Once it has passed, your doula can finish deleting them too."
	heldNoticeOpen  = "Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file for a period set by law. It counts from the last visit on a claim, the last day the claim was sent, or the day it was paid, whichever is latest. Once it has passed, your doula can finish deleting them too."

	msgNoHold         = "No records are held for this Client"
	msgHoldFinished   = "These held records were already deleted"
	msgAlreadyTold    = "Someone already recorded that this Client was told"
	msgHoldNotOverFmt = "These records must be kept until %s"
	msgHoldUnpaid     = "These records must be kept until the payer has finished with the claim and the period the law sets ends"
)

// submittedClaimLines picks the lines of every Claim version the clearinghouse
// took (or still has queued), the Practice mailed on paper, or a payer answered,
// on an Engagement of the Client in $1. A version the clearinghouse's own edits refused, or whose send gave up,
// was never submitted to a payer and holds nothing. A Claim withdrawn or
// reversed since was submitted all the same, and holds (#3919). carried is the
// Payer period a line went with: a draft's is the one that covers its day now.
const submittedClaimLines = `
	FROM claim_lines l
	JOIN claim_versions v ON v.id = l.version_id
	JOIN claims c ON c.id = v.claim_id
	JOIN engagements e ON e.id = c.engagement_id
	CROSS JOIN LATERAL (SELECT COALESCE((
	     SELECT p.id FROM payer_periods p
	      WHERE v.status = 'draft' AND p.engagement_id = c.engagement_id
	        AND p.effective_from <= l.service_date AND (p.effective_to IS NULL OR p.effective_to >= l.service_date)), l.payer_period_id) AS id) carried
	WHERE e.client_id = $1
	  AND EXISTS (SELECT 1 FROM ` + claimSends + ` s WHERE s.version_id = v.id)`

// claimSends is every send of a Claim version that reached its payer or still
// can, and every one shown only by the payer's answer (#4381). at is empty while
// one is queued.
const claimSends = `(SELECT s.claim_id, s.version_id, COALESCE(s.sent_at, s.dead_lettered_at) AS at, s.created_at FROM claim_submissions s WHERE ` + submitted + `
	UNION ALL SELECT f.claim_id, f.version_id, f.recorded_at, f.recorded_at FROM claim_paper_filings f WHERE f.corrects_id IS NULL
	UNION ALL ` + waiting + `)`

// waiting is each version the payer answered before a record that it went. A
// refusal by the clearinghouse is no payer's answer.
const waiting = `SELECT own.claim_id, own.id AS version_id, a.received_at AS at, a.received_at AS created_at` + claimwaiting.KeptAnswers + `
   AND NOT (a.kind = 'acknowledgment' AND a.contents @> '{"fromClearinghouse": true, "rejected": true}')
   AND NOT EXISTS (SELECT 1 FROM claim_versions v WHERE v.id = own.id AND ` + claimwaiting.WentOut + `)`

// filedSpellings picks, for each Claim of the Client in $1 a payer was sent,
// the Eligibility check whose spelling of the name and date of birth the Claim
// last went with before the Erasure: the newest one that gave a spelling by the
// time of that send. A Claim still queued goes with the newest of all (#4072).
const filedSpellings = `
	SELECT filed.id, sent.claim_id, sent.payer_period_id
	  FROM (SELECT c.id AS claim_id, carried.id AS payer_period_id, (SELECT max(s.at) FROM ` + claimSends + ` s
	                 WHERE s.claim_id = c.id
	                   AND s.at <= COALESCE((SELECT h.held_at FROM client_erasure_holds h WHERE h.client_id = $1), 'infinity')) AS at` + submittedClaimLines + `
	         GROUP BY c.id, carried.id) sent
	  JOIN LATERAL (SELECT k.id FROM eligibility_checks k
	                 WHERE k.payer_period_id = sent.payer_period_id AND k.reported_last_name IS NOT NULL AND k.checked_at <= COALESCE(sent.at, 'infinity')
	                 ORDER BY k.checked_at DESC LIMIT 1) filed ON true`

const submitted = `(s.outcome = 'accepted' OR s.status IN ('pending', 'sent') AND s.outcome IS NULL)`

// billedDay is the last day the Claim was sent, in the Practice's zone ($2). A
// Claim mailed on paper was sent on the day it was mailed, whenever that was
// recorded, and a mailing corrected since says nothing (#4232). It is empty where
// only the payer's answer shows the Claim went.
const billedDay = `COALESCE(GREATEST((SELECT max((COALESCE(s.sent_at, s.dead_lettered_at, s.created_at) AT TIME ZONE $2)::date) FROM claim_submissions s WHERE s.claim_id = c.id AND ` + submitted + `),
	(SELECT max(f.mailed_on) FROM claim_paper_filings f
	  WHERE f.claim_id = c.id AND NOT EXISTS (SELECT 1 FROM claim_paper_filings n WHERE n.corrects_id = f.id)))::text, '')`

// paymentDay is the day of the Claim's last remittance, whatever it paid, one
// on paper as a person typed it included while it still says what the payer did.
const paymentDay = `COALESCE(GREATEST(c.paid_on, (SELECT max(` + claimmoney.PaymentDay + `)
	  FROM claim_payments p WHERE p.claim_id = c.id),
	(SELECT max(a.answered_on) FROM claim_payer_answers a WHERE a.claim_id = c.id AND ` + claimmoney.PaperCounts + `))::text, '')`

// decided is whether the payer has finished with the Claim: it paid, said it
// pays nothing, reversed the Claim, took its withdrawal, or rejected the
// newest version it was sent.
const decided = `(c.paid_on IS NOT NULL
	OR EXISTS (SELECT 1 FROM claim_payer_answers a WHERE a.claim_id = c.id AND ` + claimmoney.PaperCounts + `)
	OR EXISTS (SELECT 1 FROM claim_payments p JOIN claim_versions pv ON pv.id = p.version_id WHERE p.claim_id = c.id
	            AND (p.status_code = '22' OR pv.frequency_code = '8' OR (p.paid_cents = 0 AND p.status_code IN ('1', '2', '3', '4'))))
	OR EXISTS (SELECT 1 FROM claim_acknowledgments a JOIN claim_versions w ON w.id = a.version_id
	            WHERE a.claim_id = c.id AND a.accepted AND NOT a.from_clearinghouse AND w.frequency_code = '8')
	OR (NOT EXISTS (SELECT 1 FROM claim_payments p WHERE p.claim_id = c.id)
	    AND EXISTS (SELECT 1 FROM claim_acknowledgments a WHERE a.claim_id = c.id AND NOT a.accepted
	                 AND a.version_id = (SELECT n.id FROM claim_versions n WHERE n.claim_id = c.id AND n.status = 'frozen'
	                                       AND EXISTS (SELECT 1 FROM ` + claimSends + ` s WHERE s.version_id = n.id)
	                                      ORDER BY n.version DESC LIMIT 1))))`

// lastVisit is the day of the Client's last Visit with the Practice that has
// begun, on a Claim or not, by the instant in $3.
const lastVisit = `COALESCE((SELECT max((COALESCE(lv.started_at, lv.scheduled_at) AT TIME ZONE $2)::date)
	  FROM visits lv JOIN engagements le ON le.id = lv.engagement_id
	 WHERE le.client_id = $1 AND COALESCE(lv.started_at, lv.scheduled_at) <= $3)::text, '')`

// bornOn is the Client's date of birth, from the held records once erased.
const bornOn = `COALESCE((SELECT h.date_of_birth FROM client_erasure_holds h WHERE h.client_id = $1),
	(SELECT b.date_of_birth FROM clients b WHERE b.id = $1))::text`

// unrecorded is whether the payer answered the Claim before a record of the day
// it went.
const unrecorded = `EXISTS (SELECT 1 FROM (` + waiting + `) w WHERE w.claim_id = c.id)`

type submittedClaim struct {
	payerID    string
	days       payerrates.ClaimDays
	unrecorded bool
}

func submittedClaims(ctx context.Context, tx *sql.Tx, practiceID, clientID string) ([]submittedClaim, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return nil, fmt.Errorf("client: read submitted claims: %w", err)
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT l.payer_id, min(l.service_date)::text, max(l.service_date)::text, COALESCE(`+bornOn+`, ''), `+lastVisit+`, `+billedDay+`, `+paymentDay+`, NOT `+decided+`, `+unrecorded+submittedClaimLines+`
		 GROUP BY c.id, l.payer_id, c.paid_on ORDER BY c.id`, clientID, zone.String(), clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read submitted claims: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []submittedClaim
	for rows.Next() {
		var sc submittedClaim
		if err := rows.Scan(&sc.payerID, &sc.days.FirstService, &sc.days.Service, &sc.days.BornOn, &sc.days.LastVisit, &sc.days.Billed, &sc.days.Payment, &sc.days.AwaitingPayment, &sc.unrecorded); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan submitted claim: %w", err)
		}
		sc.days.AwaitingPayment = sc.days.AwaitingPayment || sc.unrecorded
		out = append(out, sc)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate submitted claims: %w", err)
	}
	return out, nil
}

// OpenReason is why a hold has no end date yet (#4610).
type OpenReason string

const (
	// OpenMailingUnrecorded is a Claim the payer answered while nobody has
	// recorded the day it was mailed, which is the Practice's to record.
	OpenMailingUnrecorded OpenReason = "mailing_unrecorded"
	// OpenPayerUndecided is a Claim the payer has not finished with.
	OpenPayerUndecided OpenReason = "payer_undecided"
	// OpenNoPeriod is a Claim whose payer states no retention period.
	OpenNoPeriod OpenReason = "no_period"
)

// openReasons is every OpenReason, the one a person can act on first: where
// several Claims keep a hold open, that is the one it names.
var openReasons = []OpenReason{OpenMailingUnrecorded, OpenPayerUndecided, OpenNoPeriod}

// holdEnd is the day the latest of the Claims' retention periods ends, from
// the payer's own rule in the rates file. It is computed on every read, so a
// later send or payment moves it. A Claim whose period counts from a payment
// not yet made, or whose payer states no period, keeps the hold open, and
// reason says which.
func holdEnd(claims []submittedClaim) (until string, reason OpenReason) {
	file := payerrates.Must()
	open := map[OpenReason]bool{}
	for _, c := range claims {
		payer, _ := file.Payer(c.payerID)
		end, ok := payer.Retention.Until(c.days)
		if !ok {
			open[c.openReason(payer.Retention)] = true
			continue
		}
		until = max(until, end)
	}
	for _, r := range openReasons {
		if open[r] {
			return "", r
		}
	}
	return until, ""
}

func (c submittedClaim) openReason(retention *payerrates.Retention) OpenReason {
	switch {
	case retention == nil:
		return OpenNoPeriod
	case c.unrecorded:
		return OpenMailingUnrecorded
	default:
		return OpenPayerUndecided
	}
}

// HeldSummary is what an Erasure that held fields tells the Owner, and
// through her the Client: which fields, until when, and the fixed wording.
type HeldSummary struct {
	Until           *string `json:"until,omitempty"`
	AwaitingPayment bool    `json:"awaitingPayment"`
	// OpenReason is absent where Until is given.
	OpenReason OpenReason `json:"openReason,omitempty"`
	Notice     string     `json:"notice"`
}

func summarize(claims []submittedClaim) HeldSummary {
	until, reason := holdEnd(claims)
	if reason != "" {
		return HeldSummary{AwaitingPayment: true, OpenReason: reason, Notice: heldNoticeOpen}
	}
	day, _ := time.Parse(time.DateOnly, until)
	return HeldSummary{Until: &until, Notice: fmt.Sprintf(heldNoticeDated, day.Format("January 2, 2006"))}
}

// holdClaimFields copies the fields a submitted Claim carried out of the
// Client's row into her hold row, ahead of the redaction. It reports nil where
// no Claim was submitted on one of her Engagements: nothing is held for a
// Practice that merely could have billed.
func holdClaimFields(ctx context.Context, tx *sql.Tx, practiceID, clientID string, now time.Time) (*HeldSummary, error) {
	claims, err := submittedClaims(ctx, tx, practiceID, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if len(claims) == 0 {
		return nil, nil //nolint:nilnil // nil summary is the answer: nothing is held
	}
	summary := summarize(claims)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO client_erasure_holds (client_id, practice_id, held_at, client_notice, given_name, family_name, preferred_name, date_of_birth,
		        address_line1, address_line2, address_locality, address_region, address_postal_code)
		 SELECT id, $2, $3, $4, given_name, family_name, preferred_name, date_of_birth,
		        address_line1, address_line2, address_locality, address_region, address_postal_code
		   FROM clients WHERE id = $1 AND practice_id = $2`, clientID, practiceID, now, summary.Notice); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: hold claim fields: %w", err)
	}
	return &summary, nil
}

// HeldFields are the held values, read only through the Owner's held-records
// view.
type HeldFields struct {
	GivenName         *string `json:"givenName,omitempty"`
	FamilyName        *string `json:"familyName,omitempty"`
	PreferredName     *string `json:"preferredName,omitempty"`
	DateOfBirth       *string `json:"dateOfBirth,omitempty"`
	AddressLine1      *string `json:"addressLine1,omitempty"`
	AddressLine2      *string `json:"addressLine2,omitempty"`
	AddressLocality   *string `json:"addressLocality,omitempty"`
	AddressRegion     *string `json:"addressRegion,omitempty"`
	AddressPostalCode *string `json:"addressPostalCode,omitempty"`
}

// FiledSpelling is the name and date of birth a held Claim went to its payer
// with, where the payer had given its own spelling of them.
type FiledSpelling struct {
	GivenName   *string `json:"givenName,omitempty"`
	FamilyName  *string `json:"familyName,omitempty"`
	DateOfBirth *string `json:"dateOfBirth,omitempty"`
}

// Hold is what an Owner reads of an erased Client's held records.
type Hold struct {
	Held            bool       `json:"held"`
	HeldAt          *time.Time `json:"heldAt,omitzero"`
	Until           *string    `json:"until,omitempty"`
	AwaitingPayment bool       `json:"awaitingPayment,omitempty"`
	OpenReason      OpenReason `json:"openReason,omitempty"`
	CanFinish       bool       `json:"canFinish,omitempty"`
	FinishedAt      *time.Time `json:"finishedAt,omitzero"`
	// Notice is the wording as it stood at the Erasure. It says "today", and
	// nobody is told twice, so it does not follow Until when that moves.
	Notice string `json:"notice,omitempty"`
	// ToldAt and ToldBy are when an Owner recorded giving the Client the
	// Notice, and that Owner's name. Absent until then.
	ToldAt    *time.Time  `json:"toldAt,omitzero"`
	ToldBy    string      `json:"toldBy,omitempty"`
	Fields    *HeldFields `json:"fields,omitzero"`
	MemberIDs []string    `json:"memberIds,omitempty"`
	// PayerSpellings is each different spelling the held Claims were filed with.
	PayerSpellings []FiledSpelling `json:"payerSpellings,omitempty"`
}

// readHold reads a hold and records the read of its values. A caller that asks
// for the lock is about to change the hold and shows nothing it read, so that
// one is not recorded.
func readHold(ctx context.Context, tx *sql.Tx, practiceID, clientID string, forUpdate bool) (Hold, error) {
	query := `SELECT held_at, finished_at, client_notice, told_at,
	                 CASE WHEN told_at IS NOT NULL THEN COALESCE((SELECT s.name FROM staff s WHERE s.id = told_by), $2) ELSE '' END,
	                 given_name, family_name, preferred_name, date_of_birth::text,
	                 address_line1, address_line2, address_locality, address_region, address_postal_code
	            FROM client_erasure_holds WHERE client_id = $1`
	if forUpdate {
		query += ` FOR UPDATE`
	}
	var held time.Time
	var finished sql.NullTime
	var out Hold
	var f HeldFields
	err := tx.QueryRowContext(ctx, query, clientID, activity.DepartedStaffName).Scan(&held, &finished, &out.Notice, &out.ToldAt, &out.ToldBy, &f.GivenName, &f.FamilyName, &f.PreferredName, &f.DateOfBirth,
		&f.AddressLine1, &f.AddressLine2, &f.AddressLocality, &f.AddressRegion, &f.AddressPostalCode)
	if errors.Is(err, sql.ErrNoRows) {
		return Hold{}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Hold{}, fmt.Errorf("client: read hold: %w", err)
	}
	out.HeldAt = &held
	if finished.Valid {
		out.FinishedAt = &finished.Time
		return out, nil
	}
	out.Held, out.Fields = true, &f
	if forUpdate {
		if err := lockClaims(ctx, tx, clientID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return Hold{}, err
		}
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: a Practice always holds a valid zone, written by signup and validated on change
		return Hold{}, fmt.Errorf("client: read hold: %w", err)
	}
	claims, err := submittedClaims(ctx, tx, practiceID, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Hold{}, err
	}
	summary := summarize(claims)
	out.Until, out.AwaitingPayment, out.OpenReason = summary.Until, summary.AwaitingPayment, summary.OpenReason
	out.CanFinish = summary.Until != nil && string(practicetimezone.DayOf(clock.Now(ctx), zone)) >= *summary.Until
	if out.MemberIDs, err = heldMemberIDs(ctx, tx, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Hold{}, err
	}
	if out.PayerSpellings, err = heldSpellings(ctx, tx, clientID); err != nil || forUpdate {
		return out, err
	}
	if err := sealedread.Record(ctx, tx, sealedread.Read{ClientID: clientID, Source: sealedread.HeldRecords,
		Fields: []sealedread.Field{sealedread.Name, sealedread.DateOfBirth, sealedread.Address, sealedread.MemberID, sealedread.PayerSpelling}}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Hold{}, fmt.Errorf("client: %w", err)
	}
	return out, nil
}

func heldSpellings(ctx context.Context, tx *sql.Tx, clientID string) ([]FiledSpelling, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT DISTINCT k.reported_first_name, k.reported_last_name, k.reported_date_of_birth::text
		   FROM eligibility_checks k JOIN (`+filedSpellings+`) f ON f.id = k.id ORDER BY 2, 1, 3`, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read held spellings: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []FiledSpelling
	for rows.Next() {
		var s FiledSpelling
		if err := rows.Scan(&s.GivenName, &s.FamilyName, &s.DateOfBirth); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan held spelling: %w", err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate held spellings: %w", err)
	}
	return out, nil
}

// lockClaims holds off a send or a payment on the Client's Claims until the
// caller's transaction ends, so a hold is never finished on a date one of
// them is moving, and waits for a send under way, so its answer is not written
// behind the caller.
func lockClaims(ctx context.Context, tx *sql.Tx, clientID string) error {
	if _, err := tx.ExecContext(ctx,
		`SELECT s.id FROM claim_submissions s JOIN claims c ON c.id = s.claim_id JOIN engagements e ON e.id = c.engagement_id
		  WHERE e.client_id = $1 ORDER BY s.id FOR UPDATE OF s`, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: lock submissions: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`SELECT c.id FROM claims c JOIN engagements e ON e.id = c.engagement_id WHERE e.client_id = $1 ORDER BY c.id FOR UPDATE OF c`, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: lock claims: %w", err)
	}
	return nil
}

func heldMemberIDs(ctx context.Context, tx *sql.Tx, clientID string) ([]string, error) {
	var joined string
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(string_agg(DISTINCT p.member_id, chr(31)), '') FROM payer_periods p
		  WHERE p.member_id IS NOT NULL AND p.id IN (SELECT carried.id`+submittedClaimLines+`)`, clientID).Scan(&joined); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read held member IDs: %w", err)
	}
	return strings.FieldsFunc(joined, func(r rune) bool { return r == 0x1f }), nil
}

// HoldHandler is the Owner's read of what an erased Client's Erasure held and
// until when. Owner-only like the Erasure: the held values are the personal
// data the rest of the product no longer shows. Must be mounted behind
// staffauth.Middleware.
func HoldHandler() apierr.Endpoint[Hold] {
	return staffauth.HandlerOf(func(w apierr.Reply[Hold], r *http.Request, c staffauth.Call) {
		if _, ok := lookupErasedAt(w, r, c.Tx, c.ID("clientId"), c.PracticeID, false); ok {
			writeHold(w, r, c)
		}
	}, staffauth.PathID("Client", "clientId"))
}

// FinishErasureHandler is the Owner finishing an Erasure that held fields:
// refused until the payer's retention period has ended, and then the only
// thing that destroys the held values. Nothing runs it on a timer, because a
// period can be tolled by an audit the product cannot see (ADR-0031's
// amendment). Must be mounted behind staffauth.Middleware.
func FinishErasureHandler() apierr.Endpoint[Hold] {
	return staffauth.HandlerOf(func(w apierr.Reply[Hold], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		clientID := c.ID("clientId")
		hold, ok := lockOpenHold(w, r, c)
		if !ok {
			return
		}
		if !hold.CanFinish {
			message := msgHoldUnpaid
			if hold.Until != nil {
				day, _ := time.Parse(time.DateOnly, *hold.Until)
				message = fmt.Sprintf(msgHoldNotOverFmt, day.Format("January 2, 2006"))
			}
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, message, nil)
			return
		}
		now := clock.Now(ctx).UTC()
		if _, err := finishHold(ctx, c.Tx, c.PracticeID, clientID, activity.StaffActor(c.StaffID), now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeHold(w, r, c)
	}, staffauth.PathID("Client", "clientId"))
}

func writeHold(w apierr.Reply[Hold], r *http.Request, c staffauth.Call) {
	hold, err := readHold(r.Context(), c.Tx, c.PracticeID, c.ID("clientId"), false)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, hold)
}

// lockOpenHold locks the hold the path names, and answers the refusal itself
// where there is none or it is finished.
func lockOpenHold(w http.ResponseWriter, r *http.Request, c staffauth.Call) (Hold, bool) {
	if _, ok := lookupErasedAt(w, r, c.Tx, c.ID("clientId"), c.PracticeID, false); !ok {
		return Hold{}, false
	}
	hold, err := readHold(r.Context(), c.Tx, c.PracticeID, c.ID("clientId"), true)
	switch {
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	case hold.HeldAt == nil:
		apierr.WriteError(w, msgNoHold, http.StatusNotFound)
	case hold.FinishedAt != nil:
		apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgHoldFinished, nil)
	default:
		return hold, true
	}
	return Hold{}, false
}

// toldScope is the diff an erasure_notice_given entry carries: the words the
// Client was given.
type toldScope struct {
	Notice string `json:"notice"`
}

// ToldHandler records that the Owner gave the Client the hold's Notice.
// DoulaCloud sends nothing: the Client asked the Practice (ADR-0031). Must be
// mounted behind staffauth.Middleware.
func ToldHandler() apierr.Endpoint[Hold] {
	return staffauth.HandlerOf(func(w apierr.Reply[Hold], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		hold, ok := lockOpenHold(w, r, c)
		if !ok {
			return
		}
		if hold.ToldAt != nil {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgAlreadyTold, nil)
			return
		}
		now := clock.Now(ctx).UTC()
		diff, err := json.Marshal(toldScope{Notice: hold.Notice})
		if err == nil {
			_, err = c.Tx.ExecContext(ctx, `UPDATE client_erasure_holds SET told_at = $2, told_by = $3 WHERE client_id = $1`, c.ID("clientId"), now, c.StaffID)
		}
		if err == nil {
			err = activity.Record(ctx, c.Tx, activity.Entry{
				PracticeID:  c.PracticeID,
				SubjectKind: activity.SubjectClient,
				SubjectID:   c.ID("clientId"),
				Action:      string(eventErasureNoticeGiven),
				Diff:        diff,
				Actor:       activity.StaffActor(c.StaffID),
				CreatedAt:   now,
			})
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeHold(w, r, c)
	}, staffauth.PathID("Client", "clientId"))
}

// finishedScope is the diff an erasure_finished entry carries: a count, never
// a value that was destroyed.
type finishedScope struct {
	ClaimFiles int `json:"claimFiles"`
}

// FinishHoldsOfPractice finishes every open hold of a Practice whose Deletion
// is being finalized, whatever its end: the export has handed the records to
// the Practice (ADR-0031). It answers how many holds and how many returned
// claim files it emptied.
func FinishHoldsOfPractice(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) (holds, claimFiles int, err error) {
	var joined string
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(string_agg(h.client_id::text, ','), '') FROM (
		        SELECT client_id FROM client_erasure_holds WHERE practice_id = $1 AND finished_at IS NULL ORDER BY client_id FOR UPDATE) h`,
		practiceID).Scan(&joined); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, 0, fmt.Errorf("client: read open holds: %w", err)
	}
	for clientID := range strings.FieldsFuncSeq(joined, func(r rune) bool { return r == ',' }) {
		if err := lockClaims(ctx, tx, clientID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return 0, 0, err
		}
		files, err := finishHold(ctx, tx, practiceID, clientID, activity.SystemActor(), now)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return 0, 0, err
		}
		holds++
		claimFiles += files
	}
	return holds, claimFiles, nil
}

// finishHold empties what a hold kept. finished_by is empty where DoulaCloud
// finished it, on a Deletion.
func finishHold(ctx context.Context, tx *sql.Tx, practiceID, clientID string, actor activity.Actor, now time.Time) (claimFiles int, err error) {
	if _, err := tx.ExecContext(ctx,
		`UPDATE client_erasure_holds SET finished_at = $2, finished_by = NULLIF($3, '')::uuid,
		        given_name = NULL, family_name = NULL, preferred_name = NULL, date_of_birth = NULL,
		        address_line1 = NULL, address_line2 = NULL, address_locality = NULL, address_region = NULL, address_postal_code = NULL
		  WHERE client_id = $1`, clientID, now, actor.StaffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("client: finish hold: %w", err)
	}
	if _, err := redactPayerPeriods(ctx, tx, clientID, false); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, err
	}
	if err := redactEligibilityChecks(ctx, tx, clientID, false); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, err
	}
	if err := erasePayerWords(ctx, tx, clientID, false); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, err
	}
	if _, err := eraseIdempotencyKeys(ctx, tx, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, err
	}
	claimFiles, err = eraseClaimFiles(ctx, tx, clientID, now, false)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, err
	}
	diff, err := json.Marshal(finishedScope{ClaimFiles: claimFiles})
	if err != nil {
		// coverage:ignore reason: a struct of one int always marshals
		return 0, fmt.Errorf("client: marshal finish diff: %w", err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectClient,
		SubjectID:   clientID,
		Action:      string(eventErasureFinished),
		Diff:        diff,
		Actor:       actor,
		CreatedAt:   now,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("client: record erasure finished: %w", err)
	}
	return claimFiles, nil
}
