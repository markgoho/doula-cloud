package billing

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"time"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
)

// DisputeState is where a bank's dispute of a Credit purchase stands: the
// credit_dispute_state enum.
type DisputeState string

// The three states. A won dispute gives the Credits back; a lost one keeps
// them; an open one also pauses new Engagements.
const (
	DisputeOpen DisputeState = "open"
	DisputeWon  DisputeState = "won"
	DisputeLost DisputeState = "lost"
)

const (
	originDisputeReturn   = "dispute_return"
	platformWebhookVar    = `SELECT set_config('app.stripe_platform_webhook', 'true', true)`
	practiceSessionVar    = `SELECT set_config('app.current_practice_id', $1, true)`
	disputePaymentLockSQL = `SELECT pg_advisory_xact_lock(hashtextextended('credit_dispute:' || $1, 0))`
)

// ErrDisputeOpen is returned while a Practice has a disputed Credit
// purchase that has not closed: no new Engagement starts until it does.
var ErrDisputeOpen = errors.New("billing: a credit purchase is in dispute")

// RequireNoOpenDispute refuses with ErrDisputeOpen while practiceID has an
// open dispute. It takes the Practice row's lock, in ConsumeCredit's mode and
// place in the lock order, so a dispute arriving at the same moment either
// waits for this transaction or is read by it.
func RequireNoOpenDispute(ctx context.Context, tx *sql.Tx, practiceID string) error {
	if _, err := tx.ExecContext(ctx, `SELECT id FROM practices WHERE id = $1 FOR NO KEY UPDATE`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: lock practice: %w", err)
	}
	var open bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM credit_disputes WHERE practice_id = $1 AND state = $2)`,
		practiceID, DisputeOpen,
	).Scan(&open); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: read open disputes: %w", err)
	}
	if open {
		return ErrDisputeOpen
	}
	return nil
}

// disputeReport is what one Stripe Dispute event says.
type disputeReport struct {
	stripeID, paymentIntentID string
	amountCents               int64
	openedAt                  time.Time
	state                     DisputeState
	// opens is false for a report that can only close a dispute already on
	// file: an inquiry that ended without becoming one.
	opens bool
}

// reportOf reads a Stripe Dispute, and ok false for one that says nothing to
// act on: an inquiry still under way, or a status Stripe has added since.
func reportOf(d stripe.Dispute) (disputeReport, bool) {
	r := disputeReport{
		stripeID:    d.ID,
		amountCents: d.Amount,
		openedAt:    time.Unix(d.Created, 0).UTC(),
		opens:       true,
	}
	if d.PaymentIntent != nil {
		r.paymentIntentID = d.PaymentIntent.ID
	}
	switch string(d.Status) {
	case "needs_response", "under_review", "appeal_needs_response", "appeal_under_review":
		r.state = DisputeOpen
	case "won":
		r.state = DisputeWon
	case "lost":
		r.state = DisputeLost
	case "warning_closed", "prevented":
		r.state, r.opens = DisputeWon, false
	default:
		return disputeReport{}, false
	}
	return r, r.stripeID != "" && r.paymentIntentID != ""
}

// disputeRow is one credit_disputes row. practiceID and lotID are empty until
// the dispute is matched to a recorded purchase.
type disputeRow struct {
	id, paymentIntentID string
	practiceID, lotID   string
	amountCents         int64
	state               DisputeState
}

// moves reports whether a dispute in state from may become to. Stripe delivers
// events in any order, so a closed dispute never reopens; only an appeal turns
// a lost one into a won one.
func moves(from, to DisputeState) bool {
	return from != to && (from == DisputeOpen || (from == DisputeLost && to == DisputeWon))
}

// recordDispute applies one report, and matched false means the payment is not
// a Credit purchase this ledger holds. Repeats and reordered deliveries of a
// dispute's events end in the same rows.
func recordDispute(ctx context.Context, tx *sql.Tx, report disputeReport) (matched bool, err error) {
	for _, q := range []struct {
		sql  string
		args []any
	}{{sql: platformWebhookVar}, {sql: disputePaymentLockSQL, args: []any{report.paymentIntentID}}} {
		if _, err := tx.ExecContext(ctx, q.sql, q.args...); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("billing: open dispute transaction: %w", err)
		}
	}

	var practiceID, lotID string
	err = tx.QueryRowContext(ctx, `SELECT practice_id, lot_id FROM credit_purchase_by_payment($1)`, report.paymentIntentID).
		Scan(&practiceID, &lotID)
	switch {
	case errors.Is(err, sql.ErrNoRows):
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("billing: find disputed purchase: %w", err)
	default:
		matched = true
		if _, err := tx.ExecContext(ctx, practiceSessionVar, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("billing: scope to practice: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `SELECT id FROM practices WHERE id = $1 FOR NO KEY UPDATE`, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("billing: lock practice: %w", err)
		}
	}

	row, found, err := disputeByStripeID(ctx, tx, report.stripeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, err
	}
	changed := false
	switch {
	case !found && !report.opens:
		return matched, nil
	case !found:
		if row, err = insertDispute(ctx, tx, report, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, err
		}
	case moves(row.state, report.state):
		changed = true
		row.state = report.state
		if _, err := tx.ExecContext(ctx, `UPDATE credit_disputes SET state = $2, closed_at = $3 WHERE id = $1`,
			row.id, row.state, clock.Now(ctx),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return false, fmt.Errorf("billing: close dispute: %w", err)
		}
	}

	switch {
	case !matched:
		return false, nil
	case row.lotID == "":
		row.practiceID, row.lotID = practiceID, lotID
		return true, settleNewDispute(ctx, tx, row)
	case changed:
		return true, closeDispute(ctx, tx, row)
	}
	return true, nil
}

func disputeByStripeID(ctx context.Context, tx *sql.Tx, stripeID string) (disputeRow, bool, error) {
	var r disputeRow
	err := tx.QueryRowContext(ctx,
		`SELECT id, stripe_payment_intent_id, COALESCE(practice_id::text, ''), COALESCE(lot_id::text, ''),
		        amount_cents, state
		   FROM credit_disputes WHERE stripe_dispute_id = $1 FOR UPDATE`, stripeID,
	).Scan(&r.id, &r.paymentIntentID, &r.practiceID, &r.lotID, &r.amountCents, &r.state)
	if errors.Is(err, sql.ErrNoRows) {
		return disputeRow{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return disputeRow{}, false, fmt.Errorf("billing: read dispute: %w", err)
	}
	return r, true, nil
}

func insertDispute(ctx context.Context, tx *sql.Tx, report disputeReport, now time.Time) (disputeRow, error) {
	r := disputeRow{paymentIntentID: report.paymentIntentID, amountCents: report.amountCents, state: report.state}
	var closedAt sql.NullTime
	if report.state != DisputeOpen {
		closedAt = sql.NullTime{Time: now, Valid: true}
	}
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO credit_disputes (stripe_dispute_id, stripe_payment_intent_id, amount_cents, state, opened_at, closed_at)
		 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		report.stripeID, report.paymentIntentID, report.amountCents, report.state, report.openedAt, closedAt,
	).Scan(&r.id); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return disputeRow{}, fmt.Errorf("billing: insert dispute: %w", err)
	}
	return r, nil
}

type disputeDiff struct {
	AmountCents int64 `json:"amountCents"`
	Credits     int   `json:"credits"`
}

// settleNewDispute is a dispute's first meeting with its purchase: it draws
// what is left of the lot, records it and tells the operator, then closes it
// where the dispute has already ended.
func settleNewDispute(ctx context.Context, tx *sql.Tx, row disputeRow) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx, `UPDATE credit_disputes SET practice_id = $2, lot_id = $3 WHERE id = $1`,
		row.id, row.practiceID, row.lotID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: match dispute: %w", err)
	}

	all, err := lotsAt(ctx, tx, row.practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	removed := 0
	for _, l := range ActDispute.from(all) {
		if l.id != row.lotID {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO credit_ledger (practice_id, origin, quantity, drawn_lot_id, dispute_id, created_at)
			 VALUES ($1, $2, $3, $4, $5, $6)`,
			row.practiceID, ActDispute.Origin, -l.remaining, l.id, row.id, now,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("billing: draw disputed lot: %w", err)
		}
		removed = l.remaining
	}

	if err := recordDisputeActivity(ctx, tx, row.practiceID, activity.ActionCreditDisputeOpened,
		disputeDiff{AmountCents: row.amountCents, Credits: removed}, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx, `SELECT queue_dispute_alert($1, $2)`, row.id, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: queue dispute alert: %w", err)
	}
	if row.state == DisputeOpen {
		return nil
	}
	return closeDispute(ctx, tx, row)
}

// closeDispute records how a matched dispute ended. Won: the Credits taken
// from the lot go back onto it, once no other dispute of the same payment is
// open or lost. A deleted Practice's balance was forfeited, so nothing comes
// back to it.
func closeDispute(ctx context.Context, tx *sql.Tx, row disputeRow) error {
	now := clock.Now(ctx)
	var taken int
	var held, deleted bool
	if err := tx.QueryRowContext(ctx,
		`SELECT
		   (SELECT COALESCE(SUM(-quantity), 0) FROM credit_ledger
		     WHERE drawn_lot_id = $1 AND origin IN ('dispute', 'dispute_return')),
		   EXISTS (SELECT 1 FROM credit_disputes
		     WHERE stripe_payment_intent_id = $2 AND id <> $3 AND state IN ('open', 'lost')),
		   (SELECT standing = 'deleted' FROM practices WHERE id = $4)`,
		row.lotID, row.paymentIntentID, row.id, row.practiceID,
	).Scan(&taken, &held, &deleted); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: read disputed credits: %w", err)
	}

	credits := taken
	if row.state == DisputeWon {
		credits = 0
		if taken > 0 && !held && !deleted {
			// A microsecond on, so the history reads the draw first where both
			// are written at once.
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO credit_ledger (practice_id, origin, quantity, drawn_lot_id, dispute_id, created_at)
				 VALUES ($1, $2, $3, $4, $5, $6)`,
				row.practiceID, originDisputeReturn, taken, row.lotID, row.id, now.Add(time.Microsecond),
			); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return fmt.Errorf("billing: return disputed credits: %w", err)
			}
			credits = taken
		}
	}
	action := activity.ActionCreditDisputeLost
	if row.state == DisputeWon {
		action = activity.ActionCreditDisputeWon
	}
	return recordDisputeActivity(ctx, tx, row.practiceID, action,
		disputeDiff{AmountCents: row.amountCents, Credits: credits}, now)
}

func recordDisputeActivity(ctx context.Context, tx *sql.Tx, practiceID string, action activity.PracticeAction, diff disputeDiff, at time.Time) error {
	raw, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: a struct of numbers and a string always marshals, not exercised by unit tests
		return fmt.Errorf("billing: marshal dispute diff: %w", err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectPractice,
		SubjectID:   practiceID,
		Action:      string(action),
		Diff:        raw,
		Actor:       activity.SystemActor(),
		CreatedAt:   at,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: record dispute activity: %w", err)
	}
	return nil
}

// settleHeldDisputes applies every dispute of paymentIntentID that arrived
// before the purchase it disputes was recorded. The caller has set the
// Practice and the platform webhook variables and holds the payment's lock.
func settleHeldDisputes(ctx context.Context, tx *sql.Tx, practiceID, lotID, paymentIntentID string) error {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, stripe_payment_intent_id, amount_cents, state FROM credit_disputes
		  WHERE stripe_payment_intent_id = $1 AND lot_id IS NULL ORDER BY opened_at, id`, paymentIntentID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: list held disputes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	held := []disputeRow{}
	for rows.Next() {
		r := disputeRow{practiceID: practiceID, lotID: lotID}
		if err := rows.Scan(&r.id, &r.paymentIntentID, &r.amountCents, &r.state); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("billing: scan held dispute: %w", err)
		}
		held = append(held, r)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("billing: iterate held disputes: %w", err)
	}
	for _, r := range held {
		if err := settleNewDispute(ctx, tx, r); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return nil
}
