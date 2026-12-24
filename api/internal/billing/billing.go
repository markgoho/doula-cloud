// Package billing owns a Practice's credit_ledger: the append-only record
// of billing credits granted to and consumed by a Practice. #74 established
// the schema, its RLS policy, and the signup-bonus grant (staffauth.signup
// inserts that row transactionally with the Practice). #75 adds Balance,
// the derived-balance read used by GetBalanceHandler and available to other
// packages. #76 adds ConsumeCredit, the seam #52's Engagement-creation flow
// will invoke to spend one credit once it's wired in (a separate ticket --
// this one only builds and tests the operation itself). #77 adds the
// purchase side: PostPurchaseHandler (Owner or Admin, creates a Stripe
// Checkout Session -- widened from Owner-only by ADR-0017) and
// PostPurchaseWebhookHandler (credits the ledger once Stripe confirms
// payment), plus the StripeClient seam the former runs Stripe API calls
// through.
package billing

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"doula-cloud/api/internal/clock"
)

// ErrNoCreditsRemaining is returned by ConsumeCredit when a Practice's
// derived balance is 0 or less -- the caller (#52's Engagement-creation
// handler) turns this into a "no credits remaining, ask a practice owner
// or admin to buy more" response.
var ErrNoCreditsRemaining = errors.New("billing: no credits remaining")

// ConsumeCredit spends one credit for practiceID, appending a -1
// credit_ledger row tagged with engagementID. It must run inside the
// caller's own transaction (tx) -- the same one that inserts the
// Engagement row -- so the consumption and the Engagement either both
// commit or both roll back.
//
// The caller (in practice, staffauth.Middleware, before the handler ever
// runs) must already have set app.current_practice_id to practiceID on
// tx, the same contract every other RLS-scoped write in this codebase
// relies on. There is no refund operation: a credit spent here stays
// spent even if the Engagement is later canceled or voided.
func ConsumeCredit(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) error {
	// Locks the Practice row for the rest of this transaction so two
	// concurrent ConsumeCredit calls for the same Practice can't both
	// read a positive balance and both insert a consumption row --
	// serialized to a plain read-balance-then-insert instead of a
	// check-then-act race. practices carries no RLS policy, so this
	// lock is unaffected by app.current_practice_id.
	//
	// Lock order: a person's own staff row where the act takes it (deleting a
	// login), the Practice, the Request, then the lot (00176's trigger). An
	// approval already holds the Practice here (staffauth.LockRoster), taken
	// before it wrote anything that points at a person (#4413).
	// NO KEY, because the caller's Engagement already holds a foreign-key
	// share lock on the Practice: under FOR UPDATE, two callers each wait on
	// the other's and deadlock (#4216).
	if _, err := tx.ExecContext(ctx, `SELECT id FROM practices WHERE id = $1 FOR NO KEY UPDATE`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: lock practice: %w", err)
	}

	// Which Credit is spent is no longer arbitrary: #420 made a Credit's
	// price part of its own row, so a consumption has to name the lot it
	// drew from. The oldest lot ActConsume admits is that lot -- one FIFO
	// rule for every draw, documented on lotsAt. A forfeited lot is
	// drained like a spent one, so a Practice whose balance was forfeited
	// has nothing to consume.
	now := clock.Now(ctx)
	all, err := lotsAt(ctx, tx, practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	lots := ActConsume.from(all)
	if len(lots) == 0 {
		return ErrNoCreditsRemaining
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO credit_ledger (practice_id, origin, quantity, consumed_engagement_id, consumed_at, drawn_lot_id, created_at)
		 VALUES ($1, $2, -1, $3, $4, $5, $4)`,
		practiceID, ActConsume.Origin, engagementID, now, lots[0].id,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: insert consumption row: %w", err)
	}
	return nil
}
