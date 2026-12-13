package superbill

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachment"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/superbillnotice"
)

// The keys a refusal's details carry, one rule each, so a caller reads which
// rule refused without parsing the message.
const (
	DetailNoLines        = "lines"
	DetailOverAmountPaid = "amountPaid"
)

// Refusal messages, one for each rule Issue enforces.
const (
	MsgNoLines        = "Add at least one line before issuing this Superbill."
	MsgFutureDate     = "A line is dated in the future."
	MsgNoUnits        = "A line needs at least one unit."
	MsgNoAttachment   = "A line names a contractor Doula who is not attached to this Engagement."
	MsgOverAmountPaid = "The charges on this Client's Superbills would come to more than the Client has paid."
	MsgNotIssuable    = "Only a draft can be issued."
)

const contractor = "contractor"

type issuableLine struct {
	serviceDate string
	units       int
	chargeCents int64
	staffID     *string
}

func refuse(w http.ResponseWriter, message, key, detail string) {
	apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, message, map[string]string{key: detail})
}

func readIssuableLines(ctx context.Context, tx *sql.Tx, superbillID string) ([]issuableLine, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT service_date::text, units, charge_cents, staff_id FROM superbill_lines WHERE superbill_id = $1 ORDER BY position`, superbillID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var lines []issuableLine
	for rows.Next() {
		var l issuableLine
		if err := rows.Scan(&l.serviceDate, &l.units, &l.chargeCents, &l.staffID); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		lines = append(lines, l)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return lines, wrap(rows.Err())
}

// refuseLines writes the refusal for the first line that breaks a rule and
// reports whether it did. No lines, then each line's units, date and doula in
// the order they sit on the page.
func refuseLines(ctx context.Context, w http.ResponseWriter, tx *sql.Tx, c staffauth.Call, lines []issuableLine, today string) (bool, error) {
	if len(lines) == 0 {
		refuse(w, MsgNoLines, DetailNoLines, "Add a line")
		return true, nil
	}
	for i, l := range lines {
		switch {
		case l.units < 1:
			refuse(w, MsgNoUnits, lineKey(i, "units"), "Enter at least one unit")
			return true, nil
		case l.serviceDate > today:
			refuse(w, MsgFutureDate, lineKey(i, "serviceDate"), "The date of service cannot be in the future")
			return true, nil
		}
		if l.staffID == nil {
			continue
		}
		m, err := attachment.ReadMembership(ctx, tx, c.PracticeID, *l.staffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, wrap(err)
		}
		if !m.Exists || m.EmploymentType != contractor {
			continue
		}
		var attached bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM engagement_attachments WHERE engagement_id = $1 AND staff_id = $2 AND state = 'granted')`,
			c.EngagementID, *l.staffID).Scan(&attached); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, wrap(err)
		}
		if !attached {
			refuse(w, MsgNoAttachment, lineKey(i, "staffId"), "Choose a Doula attached to this Engagement")
			return true, nil
		}
	}
	return false, nil
}

// otherCharges is what the Engagement's other Superbills that are not void
// state, the same set the prepare screen's Left takes off.
func otherCharges(ctx context.Context, tx *sql.Tx, engagementID, superbillID string) (int64, error) {
	var cents int64
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(l.charge_cents), 0)::bigint
		   FROM superbill_lines l JOIN superbills s ON s.id = l.superbill_id
		  WHERE s.engagement_id = $1 AND s.status <> 'voided' AND s.id <> $2`, engagementID, superbillID,
	).Scan(&cents)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return cents, wrap(err)
}

// claimReference takes the Practice's next Superbill number in the issuing
// transaction, so two issues never share one.
func claimReference(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	var seq int
	if err := tx.QueryRowContext(ctx,
		`UPDATE practices SET next_superbill_sequence = next_superbill_sequence + 1 WHERE id = $1 RETURNING next_superbill_sequence - 1`,
		practiceID).Scan(&seq); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	return fmt.Sprintf("SB-%04d", seq), nil
}

// freeze fills every column the PDF prints, lines first: the immutability
// trigger lets a draft's lines change and refuses an issued one's.
func freeze(ctx context.Context, tx *sql.Tx, c staffauth.Call, superbillID, reference string, paidCents int64) error {
	client, err := readClient(ctx, tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	p, err := readProvider(ctx, tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE superbill_lines l SET staff_name = s.name, staff_npi = s.npi, staff_certification = s.certification
		   FROM staff s WHERE l.superbill_id = $1 AND l.staff_id = s.id`, superbillID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE superbills SET status = 'issued', reference = $2, issued_at = $3, issued_by = $4, amount_paid_cents = $5,
		        client_given_name = $6, client_family_name = $7, client_date_of_birth = $8, client_address_line1 = $9,
		        client_address_line2 = $10, client_address_locality = $11, client_address_region = $12, client_address_postal_code = $13,
		        provider_billing_name = $14, provider_address_line1 = $15, provider_address_line2 = $16, provider_address_locality = $17,
		        provider_address_region = $18, provider_address_postal_code = $19, provider_phone = $20, provider_ein = $21, provider_npi = $22
		  WHERE id = $1`,
		superbillID, reference, clock.Now(ctx), c.StaffID, paidCents,
		client.GivenName, client.FamilyName, client.DateOfBirth, client.AddressLine1,
		client.AddressLine2, client.AddressLocality, client.AddressRegion, client.AddressPostalCode,
		p.BillingName, p.AddressLine1, p.AddressLine2, p.AddressLocality,
		p.AddressRegion, p.AddressPostalCode, p.Phone, p.EIN, p.NPI)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return wrap(err)
}

// IssuedSuperbill is what a successful issue hands the caller to queue
// notices from, in the issuing transaction.
type IssuedSuperbill struct {
	SuperbillID  string
	EngagementID string
	PracticeID   string
	Reference    string
	IssuedBy     string
	DoulaIDs     []string
}

// queueIssueNotices is the one call point where the issuing transaction
// queues what the issue sets in motion: the Client's Notification (#3395)
// and each named Doula's Platform Notification (#3396). It runs after the
// Superbill is frozen and before Activity is written, on the same tx, so a
// notice is queued if and only if the Superbill is issued.
func queueIssueNotices(ctx context.Context, tx *sql.Tx, s IssuedSuperbill) error {
	if err := superbillnotice.Queue(ctx, tx, s.PracticeID, s.EngagementID, s.SuperbillID, s.IssuedBy); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for _, doulaID := range s.DoulaIDs {
		if err := staffnotice.Queue(ctx, tx, staffnotice.Notice{
			PracticeID: s.PracticeID, RecipientStaffID: doulaID, Kind: staffnotice.KindSuperbillIssued,
			SubjectID: s.SuperbillID, TriggeredBy: s.IssuedBy,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return nil
}

func namedDoulas(lines []issuableLine) []string {
	seen := map[string]bool{}
	ids := []string{}
	for _, l := range lines {
		if l.staffID != nil && !seen[*l.staffID] {
			seen[*l.staffID] = true
			ids = append(ids, *l.staffID)
		}
	}
	return ids
}

// IssueHandler issues a draft: it checks the rules, claims the Practice's
// next reference, freezes everything the PDF prints, and records who did it.
// It runs behind idempotency.Wrap, so a repeated key replays the first
// answer.
func IssueHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		if !lockedDraft(w, r, c, MsgNotIssuable) {
			return
		}
		superbillID := c.ID("superbillId")
		today, err := practiceToday(ctx, tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		lines, err := readIssuableLines(ctx, tx, superbillID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		refused, err := refuseLines(ctx, w, tx, c, lines, today)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if refused {
			return
		}
		paid, total, err := paidAndTotal(ctx, tx, c.EngagementID, superbillID, lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if total > paid {
			refuse(w, MsgOverAmountPaid, DetailOverAmountPaid, "Lower the charges until they come to no more than has been paid")
			return
		}
		view, err := issue(ctx, tx, c, superbillID, lines, paid, total)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, view)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("superbill", "superbillId"))
}

func paidAndTotal(ctx context.Context, tx *sql.Tx, engagementID, superbillID string, lines []issuableLine) (paid, total int64, err error) {
	if paid, err = AmountPaidCents(ctx, tx, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, 0, err
	}
	if total, err = otherCharges(ctx, tx, engagementID, superbillID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, 0, err
	}
	for _, l := range lines {
		total += l.chargeCents
	}
	return paid, total, nil
}

func issue(ctx context.Context, tx *sql.Tx, c staffauth.Call, superbillID string, lines []issuableLine, paid, total int64) (DraftView, error) {
	reference, err := claimReference(ctx, tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DraftView{}, err
	}
	if err := freeze(ctx, tx, c, superbillID, reference, paid); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DraftView{}, err
	}
	if err := queueIssueNotices(ctx, tx, IssuedSuperbill{
		SuperbillID: superbillID, EngagementID: c.EngagementID, PracticeID: c.PracticeID,
		Reference: reference, IssuedBy: c.StaffID, DoulaIDs: namedDoulas(lines),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DraftView{}, err
	}
	if err := recordActivity(ctx, c, activity.ActionSuperbillIssued, activityDiff(reference, total, len(lines))); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DraftView{}, wrap(err)
	}
	return loadView(ctx, tx, superbillID)
}

// activityDiff is what an issued or downloaded entry carries: the
// reference, the total and the line count, and no identity column.
func activityDiff(reference string, totalCents int64, lineCount int) []byte {
	diff, err := json.Marshal(map[string]any{"reference": reference, "totalCents": totalCents, "lineCount": lineCount})
	if err != nil {
		// coverage:ignore reason: a map of strings and numbers always marshals cleanly
		return []byte("{}")
	}
	return diff
}
